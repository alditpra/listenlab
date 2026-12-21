import { questionInfo } from './practice.js';
import { normalizeHistory, readSessionStorage } from '../shared/storage.js';
import { SPEEDS } from '../presets.js';

export function createQuiz(lab) {
  const { render, state } = lab;
  // Seperti nilai tamu, jeda latihan hanya berlaku di tab ini. Jangan salin
  // audio, soal, atau jawaban benar ke penyimpanan. Simpan indeks aslinya.
  const pauseKey = 'listenlab_v17_quiz';
  const paused = (() => {
    const rows = readSessionStorage(pauseKey, []);
    return Array.isArray(rows) ? rows.filter(r => r && typeof r.topic === 'string') : [];
  })();
  let pauseSaved = true;

  function savePauses() {
    try {
      sessionStorage.setItem(pauseKey, JSON.stringify(paused));
      pauseSaved = true;
    } catch { pauseSaved = false; }
  }

  function dropPauses(match) {
    for (let i=paused.length-1; i>=0; i--) if (match(paused[i])) paused.splice(i,1);
    savePauses();
  }

  function forgetAttempt() {
    if (state.previewMode) return;
    dropPauses(r=>r.owner===state.currentUserId && r.topic===state.topicId);
  }

  function checkpointQuiz() {
    const topic = lab.catalog.getTopic();
    if (!topic || !state.quizInProgress || state.previewMode || !state.quizItems.length) return;
    const owner = state.currentUserId;
    const existing = paused.findIndex(r=>r.owner===owner && r.topic===topic.id);
    if (existing>=0) paused.splice(existing,1);
    paused.unshift({
      owner, topic:topic.id, version:topic.quizVersion, position:state.quizIndex,
      at:state.currentTime, speed:state.speedIndex, heard:state.hasListened,
      sequence:state.quizItems.map(q=>q.sourceIndex), order:state.quizItems.map(q=>q.order), answers:[...state.quizAnswers]
    });
    savePauses();
  }

  function findAttempt(topic) {
    if (!topic || topic.status!=='published') return null;
    const r=paused.find(row=>row.owner===state.currentUserId && row.topic===topic.id);
    if (!r || r.version!==topic.quizVersion || !Number.isInteger(r.position) ||
        r.position<0 || r.position>=topic.quiz.length || !Array.isArray(r.order) ||
        r.order.length!==topic.quiz.length || !Array.isArray(r.answers) ||
        (r.answers.length!==r.position && r.answers.length!==r.position+1)) return null;
    // Older checkpoints had original question order, even in a new client.
    const orderList=r.sequence ?? topic.quiz.map((_,i)=>i);
    if (!Array.isArray(orderList) || orderList.length!==topic.quiz.length || new Set(orderList).size!==topic.quiz.length ||
        orderList.some(i=>!Number.isInteger(i) || !topic.quiz[i])) return null;
    return orderList.every((sourceIndex,i)=>{
      const q=topic.quiz[sourceIndex];
      const order = r.order[i], n = q.options.length;
      return Array.isArray(order) && order.length===n && new Set(order).size===n &&
        order.every(j=>Number.isInteger(j) && j>=0 && j<n) &&
        (i>=r.answers.length || order.includes(r.answers[i]));
    }) ? r : null;
  }

  function resumeAttempt(topic, r) {
    state.quizItems=(r.sequence ?? topic.quiz.map((_,i)=>i)).map((source,i)=>{
      const q=topic.quiz[source];
      return {...q,...questionInfo(q,source),order:r.order[i],options:r.order[i].map(idx=>q.options[idx]),
        answer:r.order[i].indexOf(q.answer)};
    });
    state.quizAnswers=[...r.answers];
    state.quizIndex=r.position;
    state.selectedAnswer=r.answers[r.position] ?? null;
    state.quizScore=r.answers.filter((a,i)=>state.quizItems[i].answer===a).length;
    state.quizInProgress=true;
    state.hasListened=!!r.heard;
    state.resultWarning='';
    if (Number.isInteger(r.speed) && SPEEDS[r.speed]) lab.audio.setSpeedIndex(r.speed);
    if (Number.isFinite(r.at)) lab.audio.seekTo(r.at);
  }

  function openHistoryTopic(id) {
    const t=lab.catalog.getTopic(id);
    if (!t || t.status!=='published' || lab.network.audioUnreadable(t)) {
      lab.ui.showToast('Topik ini belum tersedia. Pilih topik lain di katalog.');
      return;
    }
    lab.session.closeProfile();
    lab.navigation.openTopic(id,false,{historyEntry:true});
  }

  function startQuiz() {
    if(!state.previewMode) lab.inventory.applyDeferredCatalog();
    state.savingQuiz=false;
    const topic = lab.catalog.getTopic();
    if(!state.previewMode && (!topic || topic.status!=='published')) {
      lab.navigation.goHome();
      lab.ui.showToast('Topik ini tidak lagi tersedia.');
      return;
    }
    if (state.resultTopic && topic) lab.audio.initAudioForTopic(topic);
    state.resultTopic=null;
    if (!topic || !topic.quiz.length) {
      lab.ui.showToast('Topik ini belum punya soal kuis.');
      return;
    }
    // Pause without resetting currentTime so Mini Player preserves position
    lab.audio.stopAllAudio(false);
    state.quizItems = quizForAttempt(topic);
    state.quizAnswers = [];
    state.resultEntryId = null;
    state.resultWarning = '';
    state.quizIndex = 0;
    state.selectedAnswer = null;
    state.quizScore = 0;
    state.quizInProgress = true;
    checkpointQuiz();
    state.view = 'quiz';
    render();
  }

  function backToPlayer() {
    checkpointQuiz();
    lab.audio.stopAllAudio(false);
    state.view = 'player';
    render();
  }

  // Kembali ke player di tengah kuis tidak menghapus jawaban:
  // kuis bisa dilanjutkan, atau diulang dari awal atas pilihan sendiri.
  function continueQuiz() {
    lab.audio.stopAllAudio(false);
    state.view = 'quiz';
    render();
  }

  function restartQuizFromPlayer() {
    lab.ui.askConfirm({
      title: 'Ulangi kuis dari awal?',
      message: 'Jawaban kuis yang sedang kamu kerjakan akan dihapus.',
      confirmLabel: 'Ya, ulangi dari awal',
      danger: true,
      onConfirm: startQuiz,
    });
  }

  function listenAgain() {
    if(!state.previewMode && lab.catalog.getTopic()?.status!=='published') {
      lab.navigation.goHome();
      lab.ui.showToast('Topik ini tidak lagi tersedia.');
      return;
    }
    const current=lab.catalog.getTopic();
    if (!current) return;
    lab.audio.initAudioForTopic(current);
    state.resultTopic=null;
    state.quizInProgress = false;
    state.rewindRepeatCount = 0;
    state.view = 'player';
    render();
    // Mulai dalam tindakan pengguna yang sama, termasuk pada browser seluler.
    lab.audio.togglePlay();
  }

  // Bekukan urutan pilihan per percobaan. Kunci mengacu pada indeks asli,
  // sehingga kembali ke pemutar tidak mengacak atau menilai ulang jawaban.
  function quizForAttempt(topic) {
    return topic.quiz.map((q,source) => {
      const order = q.options.map((_, i) => i);
      if (q.type !== 'benar_salah') {
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
      }
      return { ...q, ...questionInfo(q,source), order, options: order.map(i => q.options[i]), answer: order.indexOf(q.answer) };
    });
  }

  function submitQuizAnswer(idx) {
    const q = state.quizItems[state.quizIndex];
    if (state.view !== 'quiz' || !q || state.selectedAnswer !== null ||
        !Number.isInteger(idx) || idx < 0 || idx >= q.options.length) return;
    state.selectedAnswer = idx;
    state.quizAnswers[state.quizIndex] = idx;
    checkpointQuiz();
    const correct = idx === q.answer;
    if (correct) state.quizScore++;
    lab.audio.playSfx(correct ? 'correct' : 'wrong');
    lab.quizView.updateQuizBody(true);
  }

  function saveQuizResult(topic) {
    const previous = lab.catalog.progressFor(topic);
    const stamp = new Date().toISOString();
    const total = state.quizItems.length;
    const score = state.quizScore;
    state.progress[topic.id] = {
      quizVersion: topic.quizVersion,
      score: Math.max(previous?.score || 0, score),
      total, completed: true,
      attempts: (previous?.attempts || 0) + 1,
      lastScore: score, lastPlayedAt: stamp,
    };
    const entry = {
      id: 'hist-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      topicId: topic.id, topicTitle: topic.title, quizVersion: topic.quizVersion,
      accent: lab.catalog.getAccentMeta(topic.accent).label,
      score, total, speed: SPEEDS[state.speedIndex], completedAt: stamp,
    };
    state.resultEntryId = entry.id;
    state.history = normalizeHistory([entry, ...state.history]);

    const attempt = {
      id:entry.id, topicId:topic.id, speed:entry.speed, quizVersion:topic.quizVersion,
      epoch:lab.session.getCurrentUser()?.epoch,
      answers:state.quizItems.reduce((result,q,i)=>{
        result[q.sourceIndex]=q.order[state.quizAnswers[i]];
        return result;
      },[])
    };
    if (state.currentUserId) {
      lab.session.syncActiveDataPointers();
      lab.progress.queue.put(state.currentUserId,attempt);
      lab.progress.updateStorageWarning();
    } else {
      state.guestData.attempts.push(attempt);
      lab.progress.persistGuest();
    }
  }

  async function nextQuestion() {
    const topic = lab.catalog.getTopic();
    if (!topic || state.view !== 'quiz' || state.selectedAnswer === null || state.savingQuiz) return;
    if (state.quizIndex + 1 < state.quizItems.length) {
      state.quizIndex++;
      state.selectedAnswer = null;
      checkpointQuiz();
      lab.quizView.updateQuizBody(false);
      return;
    }

    lab.audio.stopAllAudio(false);

    state.savingQuiz = true;
    try {
      if (!state.previewMode) saveQuizResult(topic);
      forgetAttempt();
      state.quizInProgress = false;
      state.resultTopic={id:topic.id,title:topic.title,accent:topic.accent,total:topic.quiz.length};
      state.quizItems=[];
      state.quizAnswers=[];
      state.selectedAnswer=null;
      lab.audio.releasePlayer();
      lab.inventory.applyDeferredCatalog();
      state.view = 'result';
      lab.audio.playSfx('complete');
      render();
    } finally { state.savingQuiz = false; }
    if (state.currentUserId && !state.previewMode) await lab.progress.syncAttempts();
  }

  return {
    backToPlayer, checkpointQuiz, continueQuiz, dropPauses, findAttempt, listenAgain, nextQuestion,
    openHistoryTopic, paused, restartQuizFromPlayer, resumeAttempt, startQuiz, submitQuizAnswer,
    get pauseSaved() { return pauseSaved; }
  };
}
