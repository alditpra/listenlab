import test from 'node:test';
import assert from 'node:assert/strict';
import {recordedEnvironment as environment} from './local.mjs';
import { installBrowser, mount } from './browser-fixture.mjs';
import { listeningCue } from '../src/lib/client/learn/lesson.js';

async function setup(t, { admin = false } = {}) {
  const { client, sqlite } = environment();
  const browser = client();
  installBrowser(browser);
  if (admin) {
    await browser.request('/auth/register', 'POST', {
      name: 'Sari', email: 'sari@example.org', password: crypto.randomUUID()
    });
    sqlite.exec("UPDATE users SET role='admin'");
  }
  const app = mount();
  t.after(() => {
    app.destroy();
    sqlite.close();
  });
  await app.start();
  return { app, state: app.state };
}

async function complete(app, topicId, missed = []) {
  app.openTopic(topicId);
  app.startQuiz();
  for (const [i, q] of app.state.quizItems.entries()) {
    app.submitQuizAnswer(missed.includes(i) ? (q.answer+1) % q.options.length : q.answer);
    await app.nextQuestion();
  }
  assert.equal(app.state.view, 'result');
}

function cardList(app) {
  return [...app.renderCatalog().matchAll(/<article[^>]*data-topic-id="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
}

test('Daftar ringkas memindahkan arahan mendengar ke pemutar, tanpa membocorkan jawaban', async t => {
  const {app, state} = await setup(t);
  assert.equal(cardList(app).length, 18);
  state.sortOrder = 'judul';
  app.renderCatalog();
  state.homeVisibleCount = 100;
  const cards = cardList(app);
  assert.equal(cards.length, 30);
  const cues = new Set();
  for (const [,id,markup] of cards) {
    const topic = app.getTopic(id);
    const q = topic.quiz[0];
    const cue = listeningCue(topic);
    cues.add(cue);
    assert.ok(!markup.includes(cue), id);
    assert.match(markup,/lab-meta/);
    assert.match(markup,/lab-row-time/);
    assert.ok(!markup.toLowerCase().includes(q.options[q.answer].toLowerCase()), id);
    assert.doesNotMatch(markup, /lab-vocab|data-lucide="(play|clock)"/);
    assert.match(markup, /chevron-right/);
    assert.doesNotMatch(markup, /sintetis/i);
  }
  assert.ok(cues.size>1);
});

test('Kosakata hanya muncul setelah kuis versi aktif selesai, termasuk di saran dan pencarian', async t => {
  const {app,state} = await setup(t);
  const id = 'am-kopi-ny';
  state.searchQuery = 'to-go';
  assert.doesNotMatch(app.renderTopicSearch(), /option value="to-go"/);
  assert.equal(cardList(app).length, 0);
  await complete(app, id, [0]);
  app.goHome();
  assert.match(app.renderTopicSearch(), /option value="to-go"/);
  assert.match(cardList(app)[0][2], /Kosakata dari Pesan Kopi/);
  app.getTopic(id).quizVersion++;
  assert.equal(cardList(app).length, 0);
  assert.doesNotMatch(app.renderTopicSearch(), /option value="to-go"/);
});

test('Jeda di soal 2 mengubah filter desktop dan ponsel serta bisa dilanjutkan di tab yang sama', async t => {
  const {app,state} = await setup(t);
  const id = 'in-pulsa';
  app.openTopic(id);
  app.startQuiz();
  app.submitQuizAnswer(state.quizItems[0].answer);
  await app.nextQuestion();
  app.goHome();
  assert.match(app.renderCatalog(), /Isi Pulsa dan Kuota[\s\S]*Soal 2 dari 3[\s\S]*Lanjut kuis/);
  for (const desktop of [true,false]) {
    const text = app.renderFilterGroups(desktop).replace(/<[^>]+>/g, ' ').replace(/\s+/g,' ');
    assert.match(text, /Sedang dikerjakan 1/);
    assert.match(text, /Belum dicoba 29/);
  }
  state.filterStatus = 'belum';
  assert.match(app.renderCatalog(), /dari 29 topik/);
  assert.doesNotMatch(app.renderCatalog(), /in-pulsa/);
  state.filterStatus = 'berlangsung';
  assert.match(app.renderCatalog(), /Lanjut soal 2\/3/);
  const restored = mount();
  t.after(() => restored.destroy());
  await restored.start();
  restored.openTopic(id, false, { directly:true });
  assert.equal(restored.state.view,'quiz');
  assert.equal(restored.state.quizIndex,1);
  assert.equal(restored.state.quizScore,1);
  restored.goHome();
  restored.getTopic(id).quizVersion++;
  restored.state.filterStatus = 'berlangsung';
  assert.match(restored.renderCatalog(), /Tidak ada kuis yang dijeda/);
});

test('Rekomendasi mengikuti topik, dengan nilai lulus tetap tercatat ketika mengulang', async t => {
  const {app,state} = await setup(t);
  const id = 'in-pulsa';
  await complete(app,id,[1]);
  app.goHome();
  assert.match(app.renderCatalog(), /Isi Pulsa dan Kuota[\s\S]*Ulangi latihan/);
  state.filterStatus='belum-lulus';
  assert.equal(cardList(app).length,1);
  state.filterStatus='Semua';
  await complete(app,id);
  app.goHome();
  assert.match(app.renderCatalog(), /Naik Bajaj di Delhi[\s\S]*Mulai latihan/);
  assert.doesNotMatch(app.renderCatalog(), /Lanjut latihan/);
  app.openTopic(id);
  app.startQuiz();
  app.goHome();
  assert.match(app.renderTopHeader(), /aria-valuenow="1"/);
  assert.match(app.renderCatalog(), /Isi Pulsa[\s\S]*Lanjut kuis/);
  state.filterStatus = 'berlangsung';
  assert.equal(cardList(app).length,1);
  state.filterStatus = 'lulus';
  assert.match(cardList(app)[0][2], /Lulus · Lanjut soal 1\/3/);
  state.filterStatus = 'belum';
  assert.doesNotMatch(app.renderCatalog(), /in-pulsa/);
});

test('Katalog satu topik tidak menampilkan daftar kosong di bawah rekomendasi', async t => {
  const {app,state} = await setup(t);
  state.topics = [state.topics[0]];
  assert.match(app.renderCatalog(), /Mulai latihan/);
  assert.doesNotMatch(app.renderCatalog(), /0 dari 0|Tidak ada topik/);
  state.searchQuery='zzzx';
  assert.match(app.renderCatalog(), /Tidak ada topik yang cocok/);
});

test('Hasil menyisakan ringkasan, percobaan baru dimulai bersih',async t=>{
  const {app,state}=await setup(t);
  await complete(app,'am-kopi-ny',[1]);
  assert.equal(state.quizScore,2);
  assert.equal(state.resultTopic.total,3);
  assert.equal(state.resultTopic.quiz,undefined);
  assert.deepEqual(state.quizItems,[]);
  assert.deepEqual(state.quizAnswers,[]);
  app.startQuiz();
  assert.equal(state.view,'quiz');
  assert.equal(state.quizScore,0);
  assert.equal(state.quizIndex,0);
  assert.equal(state.resultTopic,null);
});

test('File yang gagal dimuat tidak mengubah status mendengar',async t=>{
  const {app,state}=await setup(t);
  let player;
  const Base=globalThis.Audio;
  globalThis.Audio=class extends Base {constructor(){super();player=this;}};
  app.openTopic('am-kopi-ny');
  assert.equal(player.src,'/api/audio/c8390249-e4fd-4417-aed2-4e909f5b805c');
  player.onerror();
  assert.equal(state.hasListened,false);
  assert.equal(state.isBuffering,false);
  assert.ok(state.audioError);
});

test('Simulasi hanya untuk pengelola, kemudian dilepas saat keluar', async t => {
  const {app} = await setup(t, {admin:true});
  app.toggleAdminMode();
  app.goAdmin('backup');
  app.setConnection('slow');
  assert.equal(app.connection.mode,'slow');
  await app.logout();
  assert.equal(app.getCurrentUser(),null);
  assert.equal(app.connection.mode,'normal');
  app.setConnection('offline');
  app.testConnection();
  assert.equal(app.connection.mode,'normal');
});

test('Panel admin memisahkan konten valid dari pekerjaan editor', async t => {
  const {app,state} = await setup(t, {admin:true});
  app.toggleAdminMode();
  const overview = app.renderAdminSummaryTab();
  const tasks = overview.split('ll-priorities')[1].split('</section>')[0];
  assert.doesNotMatch(tasks,/sintetis|ll-task/);
  assert.match(overview,/Ada rekaman/);
  assert.doesNotMatch(overview, /ll-tile/);
  const [a,b,c,d,e] = state.topics;
  a.audioMissing=true;
  b.audioPending=true;
  c.revision={...c};
  d.quiz=[];
  e.vocab=[];
  const changed = app.renderAdminSummaryTab();
  for(const label of ['Rekaman hilang','Belum ada rekaman','Revisi tersimpan','Materi belum lengkap']) {
    assert.ok(changed.includes(label+'</span><b>1 topik'),label);
  }
  assert.doesNotMatch(changed,/Belum ada kosakata/);
  assert.doesNotMatch(changed,/sintetis/);
});

test('Pemutaran ulang rekaman memakai 0,75× pada elemen audio dan mempertahankan posisi ketika dijeda', async t => {
  const {app} = await setup(t);
  const topic = app.getTopic('am-kopi-ny');
  topic.audioUrl = '/api/audio/example';
  topic.audioId = 'example';
  let audio;
  globalThis.Audio = class {
    paused = true;
    currentTime = 0;
    constructor() { audio = this; }
    removeAttribute() {} load() {}
    getAttribute(name) { return this[name]; }
    play() { this.paused=false; this.onplaying(); return Promise.resolve(); }
    pause() { this.paused=true; this.onpause?.(); }
  };
  await complete(app,topic.id,[1]);
  app.setSpeedIndex(0);
  app.listenAgain();
  assert.equal(audio.playbackRate,0.75);
  assert.equal(audio.currentTime,0);
  assert.equal(audio.paused,false);
  audio.currentTime=4;
  audio.ontimeupdate();
  app.togglePlay();
  assert.equal(app.state.currentTime,4);
  assert.equal(audio.paused,true);
  audio.currentTime=0;
  audio.ontimeupdate();
  assert.equal(app.state.currentTime,4);
  app.setSpeedIndex(1);
  app.togglePlay();
  assert.equal(audio.playbackRate,1);
  assert.equal(audio.currentTime,4);
});

test('Perubahan akun tidak menampilkan kuis dan kosakata milik tamu kepada pelajar lain', async t => {
  const {app,state} = await setup(t);
  await complete(app,'am-kopi-ny');
  app.openTopic('in-pulsa');
  app.startQuiz();
  app.goHome();
  assert.match(app.renderCatalog(),/Isi Pulsa[\s\S]*Lanjut kuis/);
  app.openAuth('register');
  state.authDraft = {name:'Dewi',email:'learner18@example.org',password:crypto.randomUUID(),mergeGuest:false};
  await app.submitAuth();
  assert.equal(app.getCurrentUser().role,'learner');
  assert.doesNotMatch(app.renderCatalog(),/Lanjut kuis/);
  assert.doesNotMatch(app.renderTopicSearch(), /option value="to-go"/);
  app.setConnection('offline');
  assert.equal(app.connection.mode,'normal');
  await app.logout();
  assert.match(app.renderCatalog(),/Isi Pulsa[\s\S]*Lanjut kuis/);
  assert.match(app.renderTopicSearch(), /option value="to-go"/);
});

test('Pengelola dapat menyimulasikan gagal muat dan kembali ke daftar tanpa kehilangan filter', async t => {
  const {app,state} = await setup(t,{admin:true});
  state.filterLevel='Dasar';
  app.toggleAdminMode();
  app.goAdmin('backup');
  app.setConnection('fail');
  assert.equal(state.view,'home');
  assert.equal(app.connection.catalog,'loading');
  await new Promise(resolve => setTimeout(resolve,400));
  assert.match(app.renderCatalog(),/Katalog belum bisa dimuat/);
  app.setConnection('normal');
  await new Promise(resolve => setTimeout(resolve,400));
  assert.match(app.renderCatalog(),/Tingkat: Dasar/);
  assert.equal(app.connection.catalog,'ready');
});

test('Mengacak jawaban dan melanjutkan dari jeda menjaga urutan jawaban untuk server',async t=>{
  const {app,state}=await setup(t);
  const topic=app.getTopic('am-update-produk');
  app.openTopic(topic.id);
  app.startQuiz();
  assert.deepEqual(state.quizItems.map(q=>q.sourceIndex),[0,1,2]);
  app.submitQuizAnswer(state.quizItems[0].answer);
  await app.nextQuestion();
  app.goHome();
  const restored=mount();
  t.after(()=>restored.destroy());
  await restored.start();
  restored.openTopic(topic.id,false,{directly:true});
  const current=restored.state;
  assert.equal(current.quizIndex,1);
  assert.deepEqual(current.quizItems.map(q=>q.sourceIndex),[0,1,2]);
  for(const q of current.quizItems.slice(1)){
    restored.submitQuizAnswer(q.answer);
    await restored.nextQuestion();
  }
  assert.equal(current.quizScore,3);
  assert.deepEqual(current.guestData.attempts.at(-1).answers,topic.quiz.map(q=>q.answer));
});

