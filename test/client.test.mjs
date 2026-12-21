import test from 'node:test';
import assert from 'node:assert/strict';
import { installBrowser, mount } from './browser-fixture.mjs';
import {recordedEnvironment as environment} from './local.mjs';

async function quiz(lab) {
  const s=lab.state;
  lab.openTopic(s.topics[0].id);
  assert.equal(s.view,'player');
  lab.startQuiz();
  assert.equal(s.view,'quiz');
  for (const q of s.quizItems) {
    lab.submitQuizAnswer(q.answer);
    await lab.nextQuestion();
  }
  assert.equal(s.view,'result');
  assert.equal(s.quizScore,s.resultTopic.total);
}

test('guest → register → sync → offline quiz → retry → new session',async()=>{
  const {client,sqlite}=environment();
  const browser=client();
  installBrowser(browser);
  let lab=mount();
  await lab.start();
  const s=lab.state;
  assert.equal(s.topics.length,30);
  await quiz(lab);
  assert.equal(s.guestData.history.length,1);
  lab.openAuth('register');
  const account={name:'Dian',email:'dian@example.org',password:crypto.randomUUID(),mergeGuest:true};
  s.authDraft={...account};
  await lab.submitAuth();
  assert.equal(s.authError,'');
  assert.equal(lab.getCurrentUser().role,'learner');
  assert.equal(s.history.length,1);
  assert.equal(s.history[0].score,s.resultTopic.total);
  assert.equal(s.guestData.history.length,0);
  lab.goHome();
  // Pelajar tidak memiliki alat simulasi admin. Tirukan status browser luring.
  Object.defineProperty(navigator,'onLine',{value:false,configurable:true});
  try { await quiz(lab); } finally { delete navigator.onLine; }
  assert.equal(localStorage.length,1);
  assert.equal((await browser.get()).users[0].history.length,1);
  lab.destroy();
  lab=mount();
  await lab.start();
  assert.equal(lab.state.history.length,2);
  assert.equal(localStorage.length,0);
  await lab.syncAttempts();
  assert.equal((await browser.get()).users[0].history.length,2);
  await lab.logout();
  assert.equal(lab.getCurrentUser(),null);
  lab.openAuth('login');
  lab.state.authDraft=account;
  await lab.submitAuth();
  assert.equal(lab.state.history.length,2);
  lab.destroy();
  sqlite.close();
});

test('admin screens, editable draft, publication, duplicate, replacement audio and rollback',async()=>{
  const {client,sqlite,objects}=environment();
  const browser=client();
  installBrowser(browser);
  await browser.request('/auth/register','POST',{name:'Tara',email:'tara@example.org',password:crypto.randomUUID()});
  sqlite.exec("UPDATE users SET role='admin'");
  const lab=mount();
  await lab.start();
  lab.toggleAdminMode();
  const s=lab.state;
  assert.equal(s.view,'admin');
  for (const [tab] of lab.adminPages) lab.goAdmin(tab);
  lab.goAdmin('topics');
  const id=s.topics[0].id;
  const title=s.topics[0].title;
  lab.openAdminTopicModal(id);
  for (const section of ['info','audio','words','quiz','preview']) {
    s.editorPage=section;
    assert.ok(lab.renderTopicEditor().includes('topic-editor'));
  }
  s.adminTopicDraft.title='Materi baru';
  await lab.saveAdminTopic(null,'draft');
  assert.equal(s.topics[0].title,title);
  assert.equal(s.topics[0].revision?.title,'Materi baru',lab.transfer.error);
  lab.openAdminTopicModal(id);
  await lab.saveAdminTopic(null,'published');
  assert.equal((await browser.get()).topics[0].title,'Materi baru',lab.transfer.error);
  const recording=new File(['ID3','a'.repeat(1024)],'suara.mp3',{type:'audio/mpeg'});
  await lab.saveQuickRecording(s.topics[0],recording);
  assert.equal(objects.size,2);
  assert.match(s.topics[0].audioUrl,/^\/api\/audio\//);
  await lab.duplicateAdminTopic(id);
  assert.equal(s.topics.length,31);
  assert.equal((await browser.get()).topics.length,31);
  sqlite.exec('UPDATE catalog SET revision=revision+1');
  await lab.duplicateAdminTopic(id);
  assert.equal(s.topics.length,31);
  lab.destroy();
  sqlite.close();
});

async function adminLab(t,extra=0) {
  const {client,sqlite,objects}=environment();
  const browser=client();
  installBrowser(browser);
  await browser.request('/auth/register','POST',{name:'Guru',email:'guru@example.org',password:crypto.randomUUID()});
  sqlite.exec("UPDATE users SET role='admin'");
  const insert=sqlite.prepare("INSERT INTO users(id,name,email,credential,created_at) VALUES(?,?,?,'fixture','2099-02-01')");
  for(let i=0;i<extra;i++) insert.run('u'+i,'Siswa '+i,i+'@example.org');
  const lab=mount();
  await lab.start();
  lab.toggleAdminMode();
  lab.goAdmin('topics');
  t.after(()=>{lab.destroy();sqlite.close();});
  return {browser,lab,sqlite,objects};
}

test('Konflik pada topik yang sama menjaga versi server dan menawarkan salinan draf',async t=>{
  const {browser,lab}=await adminLab(t);
  const item=lab.state.topics[0];
  lab.openAdminTopicModal(item.id);
  lab.state.adminTopicDraft.title='Draf dari tab ini';
  const changed={...item,title:'Judul terbaru di server'};
  assert.equal((await browser.request('/admin/topics/'+item.id,'PUT',{item:changed,revision:1})).status,200);
  await lab.saveAdminTopic(null,'draft');
  assert.equal(lab.state.adminTopicDraft.title,'Draf dari tab ini');
  assert.equal(lab.state.editorConflict,true);
  assert.equal(lab.state.topics[0].title,changed.title);
  await lab.saveAdminTopic(null,'draft');
  const dialog=lab.state.confirmDialog;
  assert.match(dialog.confirmLabel,/salinan/);
  lab.state.confirmDialog=null;
  await dialog.onConfirm();
  const next=await browser.get();
  assert.equal(next.topics.find(row=>row.id===item.id).title,changed.title);
  assert.equal(next.topics.find(row=>row.id===item.id).revision,undefined);
  assert.ok(next.topics.some(row=>row.id!==item.id && row.title==='Draf dari tab ini' && row.status==='draft'));
});

test('Penyimpanan biasa melalui editor hanya mengirim satu topik dan ID revisi',async t=>{
  const {browser,lab}=await adminLab(t);
  const [topic,other]=lab.state.topics;
  const fetchLocal=globalThis.fetch, calls=[];
  globalThis.fetch=(url,init)=>{
    if(init.method==='PUT') calls.push({url,payload:JSON.parse(init.body)});
    return fetchLocal(url,init);
  };
  lab.openAdminTopicModal(topic.id);
  lab.state.adminTopicDraft.title='Ubah satu judul';
  await lab.saveAdminTopic(null,'published');
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'/api/admin/topics/'+topic.id);
  assert.deepEqual(Object.keys(calls[0].payload).sort(),['item','revision']);
  assert.equal(lab.state.topics[1],other);
  assert.equal((await browser.get()).topics[0].title,'Ubah satu judul');
});

test('Direktori memuat halaman berikut, menjaga profil di luar halaman dan mengabaikan respons lama',async t=>{
  const {lab,browser}=await adminLab(t,38);
  const snapshots=[];
  const unsubscribe=lab.watchDirectory(page=>snapshots.push(page));
  t.after(unsubscribe);
  lab.goAdmin('users');
  await lab.loadDirectory();
  assert.equal(lab.getCurrentUser().id,browser.uid);
  assert.equal(lab.state.users.length,20);
  await lab.loadDirectory(true);
  assert.equal(snapshots.at(-1).users.length,39);
  assert.equal(snapshots.at(-1).more,false);
  const entered=Promise.withResolvers(), resume=Promise.withResolvers(), local=globalThis.fetch;
  globalThis.fetch=async (url,init)=>{
    if(url.includes('role=learner')) {entered.resolve();await resume.promise;}
    return local(url,init);
  };
  const older=lab.filterDirectory('learner');
  await entered.promise;
  try {await lab.filterDirectory('admin');} finally {resume.resolve();}
  await older;
  assert.equal(snapshots.at(-1).total,1);
  assert.equal(snapshots.at(-1).users[0].id,browser.uid);
  assert.equal(lab.state.directoryLoading,false);
});

test('Unggahan cepat tidak menimpa topik yang sama bila berubah selama pengiriman',async t=>{
  const {browser,lab,objects,sqlite}=await adminLab(t);
  const [topic]=lab.state.topics;
  const entered=Promise.withResolvers(),resume=Promise.withResolvers(),local=globalThis.fetch;
  globalThis.fetch=async (url,init)=>{
    if(url==='/api/audio') {entered.resolve();await resume.promise;}
    // DELETE dapat selesai setelah beberapa putaran event loop.
    if(init.method==='DELETE' && url.startsWith('/api/audio/')) {
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    return local(url,init);
  };
  const file=new File(['ID3','x'.repeat(1024)],'uji.mp3',{type:'audio/mpeg'});
  const save=lab.saveQuickRecording(topic,file);
  await entered.promise;
  try {
    lab.openAdminTopicModal(topic.id);
    lab.state.adminTopicDraft.title='Ubah saat unggah';
    await lab.saveAdminTopic(null,'published');
  } finally {resume.resolve();await save;}
  const [current]=(await browser.get()).topics;
  assert.equal(current.title,'Ubah saat unggah');
  assert.equal(current.audioId,'c8390249-e4fd-4417-aed2-4e909f5b805c');
  assert.equal(objects.size,1);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM recordings').get().n,1);
});
