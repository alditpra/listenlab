/**
 * ListenLab v17 / 17.1.0 — enam tes regresi untuk hasil review.
 *
 * Letakkan berkas ini di sebelah package.json pada proyek hasil ekstraksi.
 * Jalankan "node --test ListenLab-review.test.mjs" dari direktori itu dengan Node 24.
 * Tes mengharapkan perilaku setelah perbaikan sehingga keenamnya gagal pada ZIP awal.
 *
 * Menggunakan controller, handler API dan migrasi asli. SQLite berada di memori.
 * DOM, penyimpanan browser, jam tunggu jaringan dan R2 adalah simulasi lokal.
 * Tidak ada koneksi ke Cloudflare atau perubahan pada berkas aplikasi.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { createLab } from './src/lib/client/runtime.js';
import {recordedEnvironment as environment} from './test/local.mjs';

const account = email => ({ name: 'Pengguna Uji', email, password: crypto.randomUUID() });

function storage() {
  const entries = new Map();
  return {
    setItem(k,v) { entries.set(k, String(v)); },
    getItem(k) { return entries.get(k) ?? null; },
    removeItem(k) { entries.delete(k); },
    get length() { return entries.size; },
    key(i) { return [...entries.keys()][i] ?? null; }
  };
}

// Meniru operasi yang dipakai draftStore. Transaksi selesai pada microtask berikutnya.
function indexedStore(entries) {
  const db = {
    close() {},
    transaction() {
      function finish(result) {
        queueMicrotask(() => tx.oncomplete());
        return {result};
      }
      const tx = {
        objectStore: () => ({
          get(key) { return finish(structuredClone(entries.get(key))); },
          put(value,key) { entries.set(key, structuredClone(value)); return finish(key); },
          delete(key) { entries.delete(key); return finish(); }
        })
      };
      return tx;
    }
  };
  return {
    open() {
      const req = {result:db};
      queueMicrotask(() => req.onsuccess());
      return req;
    }
  };
}

function element() {
  return {
    classList:{add(){}, remove(){}, toggle(){}, contains(){return false;}},
    addEventListener(){}, removeEventListener(){}, querySelectorAll:()=>[], querySelector:()=>null,
    focus(){}, setAttribute(k,v){this[k]=v;}, removeAttribute(k){delete this[k];},
    getBoundingClientRect:()=>({top:100}), scrollIntoView(){}, style:{}, innerHTML:''
  };
}

async function setup(t,role='learner') {
  const {client,sqlite,objects} = environment();
  const admin=client(), student=client();
  const register = async (who,email) => {
    const res=await who.request('/auth/register','POST',account(email));
    assert.equal(res.status,200);
  };
  await register(admin,'teacher@example.org');
  sqlite.prepare("UPDATE users SET role='admin' WHERE id=?").run(admin.uid);
  if (role==='learner') await register(student,'student@example.org');
  const browser=role==='admin'?admin:student;
  const elements = Object.fromEntries(['app','modal-root','quick-mp3-input','catalog-results',
    'topic-editor','editor-transfer','quick-transfer','save-warning','quiz-body','quiz-progress']
    .map(id=>[id,element()]));
  const handlers=new Map(), drafts=new Map(), previous=new Map(), calls=[];
  const indexedDB=indexedStore(drafts);
  const ui={header:''};
  const win={
    navigator,indexedDB,scrollTo(){},
    matchMedia:q=>({...element(),matches:q.includes('1024px')}),
    addEventListener(k,fn){handlers.set(k,fn);},
    removeEventListener(k,fn){if(handlers.get(k)===fn)handlers.delete(k);}
  };
  const doc={
    ...element(),documentElement:element(),contains:()=>false,
    getElementById:id=>elements[id]??null
  };
  class AudioMock {
    set src(_) { this.duration=1; queueMicrotask(()=>this.onloadedmetadata?.()); }
    pause(){} load(){} removeAttribute(){}
  }
  async function localFetch(url,{method,body,headers}) {
    if (!url.startsWith('/api/')) throw new Error('Permintaan di luar API lokal');
    const input=body instanceof File ? new Uint8Array(await body.arrayBuffer()) : body && JSON.parse(body);
    const response=await browser.request(url.slice(4),method,input,headers);
    calls.push({url,method,status:response.status,revision:input?.revision});
    return response;
  }
  for(const [key,value] of Object.entries({
    localStorage:storage(),sessionStorage:storage(),window:win,document:doc,
    indexedDB, Audio:AudioMock,fetch:localFetch
  })) {
    previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
  }
  const app=createLab(controller=>{
    // Katalog membentuk HTML topbar saat layar diperbarui. paintCatalog hanya
    // mengubah #catalog-results, sehingga header terakhir dicatat terpisah.
    if (controller.state.view==='home') ui.header=controller.renderTopHeader(controller.renderTopicSearch());
  });
  t.after(()=>{
    app.destroy();
    sqlite.close();
    for (const [key,old] of previous) {
      if(old) Object.defineProperty(globalThis,key,old);
      else delete globalThis[key];
    }
  });
  await app.start();
  if(role==='admin') { app.toggleAdminMode(); app.goAdmin('topics'); }
  return {
    app,admin,student,ui,objects,drafts,calls,
    escape:()=>handlers.get('keydown')({key:'Escape'}),
    pauseRequest(url) {
      const entered=Promise.withResolvers(), release=Promise.withResolvers();
      globalThis.fetch=async (path,init)=>{
        if(path===url) { entered.resolve(); await release.promise; }
        return localFetch(path,init);
      };
      return {entered:entered.promise,resume:release.resolve};
    }
  };
}

async function complete(app) {
  for(const q of app.state.quizItems) {
    app.submitQuizAnswer(q.answer);
    await app.nextQuestion();
  }
}

async function publishChange(admin,change) {
  const data=await admin.get();
  change(data.topics);
  const res=await admin.request('/admin/catalog','PUT',data);
  assert.equal(res.status,200);
}

test('Draf luring A tetap tersedia ketika pengelola membatalkan pemulihan lalu menyimpan topik B',async t=>{
  const {app,admin,drafts,escape}=await setup(t,'admin');
  app.setConnection('offline');
  app.openAdminTopicModal();
  await tick();
  app.state.adminTopicDraft.title='Draf A';
  await app.saveAdminTopic(null,'draft');
  await tick();
  assert.equal(drafts.size,1);
  escape();
  app.setConnection('normal');
  app.openAdminTopicModal();
  await tick();
  if(app.state.confirmDialog) escape();
  assert.equal(app.state.confirmDialog,null);
  app.state.adminTopicDraft.title='Draf B';
  await app.saveAdminTopic(null,'draft');
  await tick();
  const titles=[...[...drafts.values()].map(r=>r.draft.title),
    ...(await admin.get()).topics.map(row=>row.title)];
  assert.ok(titles.includes('Draf B'),'Topik B harus berhasil disimpan.');
  assert.ok(titles.includes('Draf A'),'Draf A hilang dari penyimpanan lokal dan katalog.');
});

test('Membuka ulang topik setelah perubahan soal memakai versi terbaru dan menyimpan nilai',async t=>{
  const {app,admin,student,calls}=await setup(t);
  const id=app.state.topics[0].id;
  app.openTopic(id);
  app.startQuiz();
  await publishChange(admin,topics=>{topics[0].quiz[0].prompt='Revised first question';});
  await complete(app);
  app.goHome();
  app.openTopic(id);
  app.startQuiz();
  await complete(app);
  const after=await student.get();
  const codes=calls.filter(c=>c.url==='/api/attempts').map(c=>c.status);
  t.diagnostic('Status penyimpanan nilai '+codes.join(', '));
  assert.deepEqual(
    {quiz:app.getTopic().quizVersion, recorded:after.users[0].history[0]?.quizVersion},
    {quiz:after.topics[0].quizVersion, recorded:after.topics[0].quizVersion}
  );
});

test('Menggandakan topik lain selama unggahan cepat tidak membatalkan rekaman',async t=>{
  const {app,admin,calls,objects,pauseRequest}=await setup(t,'admin');
  const [topic,other]=app.state.topics;
  const gate=pauseRequest('/api/audio');
  // Audio tiruan mengikuti fixture tes bawaan. Durasi disediakan AudioMock.
  const file=new File(['ID3','a'.repeat(1024)],'latihan.mp3',{type:'audio/mpeg'});
  const upload=app.saveQuickRecording(topic,file);
  await gate.entered;
  try { await app.duplicateAdminTopic(other.id); } finally { gate.resume(); }
  await upload;
  await tick();
  const current=(await admin.get()).topics.find(r=>r.id===topic.id);
  t.diagnostic(calls.filter(r=>r.url.startsWith('/api/audio')).map(r=>r.method+' '+r.status).join(', '));
  assert.deepEqual({files:objects.size, linked:!!current.audioId},{files:2,linked:true});
});

test('Simpan ulang draf setelah konflik di topik lain mempertahankan kedua perubahan',async t=>{
  const {app,admin,calls}=await setup(t,'admin');
  const [topic,other]=app.state.topics;
  app.openAdminTopicModal(topic.id);
  await tick();
  app.state.adminTopicDraft.title='Judul draf saya';
  await publishChange(admin,topics=>{topics[1].title='Topik lain telah diedit';});
  await app.saveAdminTopic(null,'draft');
  if(app.state.adminTopicModalOpen) await app.saveAdminTopic(null,'draft');
  const result=await admin.get();
  const writes=calls.filter(r=>r.method==='PUT').map(r=>'revisi '+r.revision+' / HTTP '+r.status);
  t.diagnostic(writes.join(', '));
  assert.equal(result.topics.find(r=>r.id===other.id).title,'Topik lain telah diedit');
  assert.equal(result.topics.find(r=>r.id===topic.id).revision?.title,'Judul draf saya');
});

test('Tombol lanjut di kuis berikutnya berfungsi saat hasil sebelumnya masih dikirim',async t=>{
  const {app,pauseRequest}=await setup(t);
  const gate=pauseRequest('/api/attempts');
  app.openTopic(app.state.topics[0].id);
  app.startQuiz();
  const saving=complete(app);
  await gate.entered;
  try {
    assert.equal(app.state.view,'result');
    app.openTopic(app.getNextPublishedTopic().id);
    app.startQuiz();
    app.submitQuizAnswer(0);
    await app.nextQuestion();
    assert.equal(app.state.quizIndex+1,2,'Seharusnya sudah menuju soal kedua.');
  } finally { gate.resume(); await saving; }
});

test('Topbar ikut menampilkan progres setelah nilai tamu digabung dari beranda',async t=>{
  const {app,student,ui}=await setup(t,'guest');
  app.openTopic(app.state.topics[0].id);
  app.startQuiz();
  await complete(app);
  app.goHome();
  app.openAuth('register');
  app.state.authDraft={...account('guest@example.org'),mergeGuest:true};
  await app.submitAuth();
  const data=await student.get();
  assert.equal(data.users[0].history.length,1);
  const progress=html=>Number(html.match(/aria-valuenow="(\d+)"/)?.[1]);
  const expected=progress(app.renderTopHeader(''));
  assert.equal(expected,1);
  assert.equal(progress(ui.header),expected,'Progres topbar berbeda dari data yang sudah tersimpan.');
});
