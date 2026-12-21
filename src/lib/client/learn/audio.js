import { SPEEDS } from '../presets.js';
import { escapeHtml, formatSpeed, formatTime } from '../shared/format.js';
import { hasAudio } from '../shared/model.js';

export function createAudio(lab) {
  const { bind, listen, state } = lab;
  let actualUrl='';
  let htmlAudio = null;
  let playToken = 0;
  let pendingSeek = null;
  let audioCtx = null;
  let frame = 0;
  let activeTimeline;
  // A media timeupdate is too sparse for a smooth playhead. Draw only the
  // active track and leave the clock and screen reader updates to timeupdate.
  function cancelFrame() {
    if (frame) window.cancelAnimationFrame(frame);
    frame=0;
    activeTimeline=null;
  }
  function updateTrack() {
    frame=0;
    if (!htmlAudio || !state.isPlaying || pendingSeek || document.hidden ||
        !['player','quiz'].includes(state.view) || !window.requestAnimationFrame) return;
    if (!activeTimeline?.fill.isConnected) {
      const fill=document.querySelector('[data-scrubber-fill]');
      const range=document.querySelector('[data-scrubber-input]');
      if (!fill || !range) return;
      activeTimeline={fill,range};
    }
    const now=htmlAudio.currentTime;
    const {fill,range}=activeTimeline;
    fill.style.transform=`scaleX(${Math.min(1,now/(state.duration||1))})`;
    if (Math.abs(range.valueAsNumber-now)>.05) range.value=now;
    frame=window.requestAnimationFrame(updateTrack);
  }
  function syncTrack() {
    if(frame)cancelFrame();
    if (htmlAudio && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) updateTrack();
  }
  listen(document,'visibilitychange',syncTrack);
  listen(window.matchMedia('(prefers-reduced-motion: reduce)'),'change',syncTrack);

  function stopAllAudio(resetTime = false, keepSeek = false) {
    cancelFrame();
    ++playToken;
    if (!keepSeek) pendingSeek = null;
    if (htmlAudio) {
      htmlAudio.pause();
      if (resetTime) {
        try { htmlAudio.currentTime = 0; } catch (err) {}
      }
    }
    state.isPlaying = state.isBuffering = false;
    if (resetTime) {
      state.currentTime = 0;
      state.audioEnded = false;
    }
    updatePlaybackUi();
  }

  function playbackFailed(message) {
    stopAllAudio(false);
    state.audioEnded = false;
    state.audioError = message;
    updatePlaybackUi();
  }

  function playbackComplete() {
    stopAllAudio(false);
    state.audioEnded = true;
    state.currentTime = state.duration;
    state.audioError = '';
    updatePlaybackUi();
  }

  function releasePlayer() {
    stopAllAudio(true);
    actualUrl = '';
    if (htmlAudio) {
      const old = htmlAudio;
      htmlAudio = null;
      old.removeAttribute('src');
      old.load();
    }
  }

  function initAudioForTopic(topic) {
    releasePlayer();
    actualUrl = hasAudio(topic) ? topic.audioUrl : '';
    state.duration = topic.durationSec || 0;
    state.audioError = '';
    if (!actualUrl) {
      state.audioError = 'Rekaman belum tersedia.';
      return;
    }
    const audio = htmlAudio = new Audio();
    audio.preload = 'metadata';
    audio.playbackRate = SPEEDS[state.speedIndex];
    const active = () => audio === htmlAudio && state.topicId === topic.id &&
      (state.view === 'player' || state.view === 'quiz' || (state.view==='admin' && state.sampleId===topic.id));
    audio.onloadedmetadata = () => {
      if (active() && Number.isFinite(audio.duration) && audio.duration > 0) {
        state.duration = audio.duration;
        syncPlayerDom();
      }
    };
    audio.onwaiting = () => {
      if (!active() || audio.paused) return;
      state.isBuffering = true;
      state.isPlaying = false;
      updatePlaybackUi();
    };
    audio.onplaying = () => {
      if (!active() || audio.paused) return;
      state.isBuffering = state.audioEnded = false;
      state.audioError = '';
      state.isPlaying = state.hasListened = true;
      updatePlaybackUi();
    };
    audio.onpause = () => {
      if (!active() || !audio.paused || audio.ended || pendingSeek || !state.isPlaying) return;
      state.currentTime = audio.currentTime;
      state.isPlaying = state.isBuffering = false;
      updatePlaybackUi();
    };
    audio.ontimeupdate = () => {
      // A delayed timeupdate from before the pause must not undo a manual seek.
      if (!active() || audio.paused || pendingSeek || state.audioEnded) return;
      state.currentTime = audio.currentTime;
      syncPlayerDom();
    };
    audio.onended = () => { if (active() && audio.ended) playbackComplete(); };
    audio.onerror = () => {
      if (active()) playbackFailed('Rekaman gagal dimuat. Periksa file atau koneksi internetmu.');
    };
    if (!lab.network.disconnected() || !lab.network.usesNetworkAudio(topic)) audio.src = actualUrl;
  }

  function startPlayback(from = state.currentTime) {
    const topic = lab.catalog.getTopic();
    if (!topic || (!['player','quiz'].includes(state.view) && !(state.view==='admin' && state.sampleId===topic.id))) return;
    stopAllAudio(false);
    const at = from >= state.duration ? 0 : Math.max(0, from);
    state.currentTime = at;
    state.audioEnded = false;
    state.audioError = '';
    state.isBuffering = true;
    updatePlaybackUi();
    if (!actualUrl) {
      playbackFailed('Rekaman belum tersedia.');
      return;
    }
    if (lab.network.usesNetworkAudio(topic) && lab.network.disconnected()) {
      playbackFailed('Koneksi terputus. Sambungkan kembali lalu tekan Coba lagi.');
      return;
    }
    const audio = htmlAudio;
    if (audio && !audio.getAttribute('src')) audio.src = actualUrl;
    const token = ++playToken;
    const failed = () => {
      if (token === playToken && audio === htmlAudio)
        playbackFailed('Rekaman belum bisa diputar. Periksa koneksi lalu coba lagi.');
    };
    try {
      audio.playbackRate = SPEEDS[state.speedIndex];
      if (Math.abs(audio.currentTime - at) > 0.02) audio.currentTime = at;
      const result = audio.play();
      if (result) result.catch(failed);
    } catch (err) { failed(); }
  }

  function togglePlay() {
    if (state.isPlaying || state.isBuffering) {
      if(htmlAudio && state.isPlaying && !pendingSeek) state.currentTime=htmlAudio.currentTime;
      stopAllAudio(false);
    }
    else if (state.audioError) retryAudio();
    else startPlayback(state.audioEnded ? 0 : state.currentTime);
  }

  function retryAudio() {
    const topic = lab.catalog.getTopic();
    if (!topic) return;
    const at = state.currentTime;
    initAudioForTopic(topic);
    startPlayback(at);
  }

  // input memperbarui tampilan saja. change mengonfirmasi satu perpindahan.
  function previewSeek(sec) {
    if (!pendingSeek) {
      const resume = state.isPlaying || state.isBuffering;
      const origin = state.currentTime;
      pendingSeek = { resume, origin };
      stopAllAudio(false, true);
    }
    state.currentTime = Math.max(0, Math.min(state.duration, Number(sec) || 0));
    state.audioEnded = false;
    syncPlayerDom();
  }

  function seekTo(sec) {
    const resume = pendingSeek ? pendingSeek.resume : state.isPlaying || state.isBuffering;
    pendingSeek = null;
    const target = Math.max(0, Math.min(state.duration, Number(sec) || 0));
    state.currentTime = target;
    state.audioEnded = target >= state.duration;
    if (resume && !state.audioEnded) { startPlayback(target); return; }
    stopAllAudio(false);
    if (htmlAudio) {
      try { htmlAudio.currentTime = target; } catch (err) {}
    }
    updatePlaybackUi();
  }

  function rewind5() {
    state.rewindRepeatCount++;
    seekTo(state.currentTime-5);
  }

  function forward5() {
    seekTo(state.currentTime+5);
  }

  function restartAudio() {
    state.rewindRepeatCount++;
    startPlayback(0);
  }

  function setSpeedIndex(idx) {
    const next = Math.max(0, Math.min(SPEEDS.length - 1, idx));
    if (next === state.speedIndex) return;
    state.speedIndex = next;
    if (next === 0) state.rewindRepeatCount = 0;
    if (htmlAudio) htmlAudio.playbackRate = SPEEDS[next];
    updatePlaybackUi();
  }

  function applySlowNudge() {
    setSpeedIndex(0);
    document.querySelector('[data-speed-index="0"]')?.focus({preventScroll:true});
  }

  function syncPlayerDom() {
    const fraction = Math.max(0, Math.min(1, state.currentTime / (state.duration || 1)));
    const label = formatTime(state.currentTime) + ' / ' + formatTime(state.duration);
    document.querySelectorAll('[data-scrubber-fill]').forEach(el => {
      el.style.transform = 'scaleX(' + fraction + ')';
    });
    document.querySelectorAll('[data-scrubber-input]').forEach(el => {
      if (Number(el.max)!==(state.duration||1)) el.max = state.duration || 1;
      if (!pendingSeek) el.value = state.currentTime;
      if(el.getAttribute?.('aria-valuetext')!==label) el.setAttribute('aria-valuetext', label);
    });
    document.querySelectorAll('[data-time-label]').forEach(el => {
      if (el.textContent !== label) el.textContent = label;
    });
  }

  function playbackLabel() {
    if (state.audioError) return 'Rekaman tidak tersedia';
    if (state.isBuffering) return 'Memuat rekaman…';
    if (state.isPlaying) return 'Sedang diputar';
    if (state.audioEnded) return state.quizInProgress ? 'Audio selesai. Lanjutkan kuismu.' : 'Audio selesai. Siap mulai kuis?';
    return state.currentTime > 0 ? 'Dijeda. Tekan putar untuk lanjut.' : 'Siap diputar';
  }

  function audioControlsLabel() {
    return state.isBuffering ? 'Batalkan pemutaran' : state.isPlaying ? 'Jeda' :
      state.audioError ? 'Coba putar lagi' : state.audioEnded ? 'Putar lagi' : 'Putar';
  }

  function playSymbols(size) {
    return '<span data-symbol="wait"><i data-lucide="loader-2" class="' + size + ' animate-spin"></i></span>' +
      '<span data-symbol="pause"><i data-lucide="pause" class="' + size + ' fill-current"></i></span>' +
      '<span data-symbol="play"><i data-lucide="play" class="' + size + ' fill-current ml-0.5"></i></span>';
  }

  function audioErrorPanel() {
    return '<div data-audio-error role="alert" class="mb-3 px-3.5 py-2 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2" ' +
      (state.audioError ? '' : 'hidden') + '><span class="flex-1">' + escapeHtml(state.audioError) +
      `</span><button type="button" data-lab-click="${bind(7, function(event) { retryAudio() })}" class="min-h-[44px] px-2 underline cursor-pointer">Coba lagi</button></div>`;
  }

  function updatePlaybackUi() {
    syncPlayerDom();
    syncTrack();
    if(state.view==='admin'){syncSample();return;}
    if (!['quiz', 'player'].includes(state.view)) return;
    const setText = (name, msg) => {
      const el = document.querySelector(name);
      if (el && el.textContent !== msg) el.textContent = msg;
    };
    setText('[data-player-status]', playbackLabel());
    setText('[data-audio-error] span', state.audioError);
    setText('[data-speed-label]', formatSpeed(SPEEDS[state.speedIndex]));
    document.querySelectorAll('[data-speed-label]').forEach(el => {
      el.setAttribute('aria-label', 'Ubah kecepatan. Saat ini ' + formatSpeed(SPEEDS[state.speedIndex]));
    });
    const mode = state.isBuffering ? 'wait' : state.isPlaying ? 'pause' : 'play';
    document.querySelectorAll('[data-play]').forEach(el => {
      el.dataset.play = mode;
      el.setAttribute('aria-label', audioControlsLabel());
    });
    document.querySelectorAll('[data-audio-error]').forEach(el => el.hidden = !state.audioError);
    document.querySelectorAll('[data-speed-index]').forEach(el => {
      el.setAttribute('aria-pressed', String(Number(el.dataset.speedIndex) === state.speedIndex));
    });
    document.querySelectorAll('.lab-quiz-start').forEach(el=>{
      el.classList.toggle('ready',state.quizInProgress || state.audioEnded);
    });
    document.querySelectorAll('[data-listen-hint]').forEach(el=>{
      const n=lab.catalog.getTopic()?.quiz.length;
      const text=`Jawab ${n} dari ${n} soal dengan benar untuk lulus.`;
      if (el.textContent!==text)el.textContent=text;
    });
    document.querySelectorAll('[data-slow-hint]').forEach(el => {
      el.hidden = !(state.rewindRepeatCount >= 2 && state.speedIndex > 0);
    });
  }

  function playSfx(type) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;

      if (type === 'correct') {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.08);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.26);
      } else if (type === 'wrong') {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.linearRampToValueAtTime(145, now + 0.15);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.075, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.23);
      } else if (type === 'complete') {
        [523.25, 659.25, 783.99].forEach((freq, idx) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          const start = now + idx * 0.085;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(start);
          osc.stop(start + 0.3);
        });
      }
    } catch (e) {}
  }

  // Satu pemutar untuk seluruh daftar. Gunakan mesin audio yang sama dengan pelajar.
  function stopSample() {
    if (!state.sampleId) return;
    releasePlayer();
    state.sampleId=null;
    state.topicId=null;
    state.audioError='';
    syncSample();
  }

  function playSample(id) {
    if (state.view!=='admin' || !lab.session.requireAdmin()) return;
    const t=lab.catalog.getTopic(id);
    if (!t) return;
    if (!hasAudio(t)) { lab.editor.openAdminTopicModal(id,'audio');return; }
    if (state.sampleId!==id) {
      stopSample();
      state.sampleId=state.topicId=id;
      state.hasListened=false;
      state.speedIndex=1;
      initAudioForTopic(t);
    }
    togglePlay();
  }

  function syncSample() {
    document.querySelectorAll('[data-sample]').forEach(btn=>{
      const active=btn.dataset.sample===state.sampleId;
      const action=active?audioControlsLabel():'Putar';
      btn.dataset.play=active&&state.isBuffering?'wait':active&&state.isPlaying?'pause':'play';
      btn.setAttribute('aria-label',action+' audio '+btn.dataset.title);
      btn.title=active&&state.audioError?'Coba lagi':action;
      btn.classList.toggle('playing',active&&state.isPlaying);
      btn.classList.toggle('has-error',active&&!!state.audioError);
    });
    const msg=document.getElementById('sample-error');
    if(msg) {
      msg.hidden=!state.sampleId||!state.audioError;
      msg.querySelector('span').textContent=state.audioError||'';
    }
  }

  return {
    applySlowNudge, audioErrorPanel, forward5, initAudioForTopic, playSample, playSfx, playSymbols,
    releasePlayer, playbackFailed, playbackLabel, previewSeek, restartAudio, rewind5, seekTo,
    setSpeedIndex, stopAllAudio, stopSample, syncSample, togglePlay, updatePlaybackUi,
    get audioCtx() { return audioCtx; }, get pendingSeek() { return pendingSeek; }
  };
}
