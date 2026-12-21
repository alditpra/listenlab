import { createDrafts } from './drafts.js';
import { MAX_AUDIO_BYTES } from '../presets.js';
import { ai, escapeHtml, formatBytes } from '../shared/format.js';
import { audioPath, completeQuizCount, createEmptyQuizQuestion, hasAudio,
  normalizeTopic, quizSignature } from '../shared/model.js';

export function createEditor(lab) {
  const { bind, listen, render, state } = lab;
  const drafts=createDrafts();
  let editorBase;
  const topicSnapshot=id=>JSON.stringify(lab.inventory.catalogSnapshot.topics.find(t=>t.id===id));

  function validateAudioFile(file) {
    if (!file) return 'Filenya tidak ketemu. Coba pilih lagi.';
    if (file.name.length>250) return 'Nama file terlalu panjang. Gunakan maksimal 250 karakter.';
    const validExt = /\.(mp3|m4a|wav|ogg|aac)$/i.test(file.name);
    const validMime = (file.type || '').startsWith('audio/') ||
      (/\.m4a$/i.test(file.name) && file.type === 'video/mp4') ||
      (/\.ogg$/i.test(file.name) && file.type === 'application/ogg');
    if (!validExt || (file.type && !validMime && file.type !== 'application/octet-stream')) {
      return 'Pilih rekaman MP3, M4A, WAV, OGG, atau AAC.';
    }
    if (!file.size) return 'File rekaman ini kosong. Pilih file lain.';
    if (file.size > MAX_AUDIO_BYTES) {
      return `File terlalu besar (${formatBytes(file.size)}). Maksimal ${formatBytes(MAX_AUDIO_BYTES)}.`;
    }
    return '';
  }

  let draftFile = null;
  let savingTopic = false;

  function discardDraftFile() {
    if (draftFile && state.adminTopicDraft) lab.inventory.releaseRecording({ audioUrl: state.adminTopicDraft.audioUrl });
    draftFile = null;
  }

  async function offerLocalDraft(topicId,opened) {
    if (!window.indexedDB) return;
    const records=await drafts.list(state.currentUserId,topicId).catch(()=>[]);
    if(!records.length || state.adminTopicDraft!==opened || editorBusy() ||
       state.adminTopicSnapshot!==editorFingerprint()) return;
    const changed=records.some(local=>local.revision!==lab.inventory.catalogSnapshot.revision);
    lab.ui.askConfirm({
      title:'Lanjutkan draf di perangkat ini?',
      choices:records.map(r=>r.draft.title || 'Draf tanpa judul'),
      message:changed?'Katalog di server telah berubah. Periksa kembali isi draf sebelum menyimpan.':
        'Ada draf yang belum dikirim ke server.',
      confirmLabel:'Buka draf',
      onConfirm: async index => {
        const local=records[index ?? 0];
        if(!local || state.adminTopicDraft!==opened) return;
        drafts.select(local.key);
        if(topicId && local.base) {
          editorBase=local.base;
          state.editorConflict=topicSnapshot(topicId)!==editorBase;
        }
        state.adminTopicDraft=local.draft;
        draftFile=local.file;
        const d=state.adminTopicDraft;
        if (draftFile) {
          d.audioId='';
          d.audioUrl=URL.createObjectURL(draftFile);
        } else {
          d.audioUrl=d.audioId?audioPath(d.audioId):'';
          if(!d.audioId) Object.assign(d,{audioName:'',durationSec:0,audioSize:0,audioPending:true});
        }
        state.adminTopicSnapshot=editorFingerprint();
        lab.dialogs.renderModal();
      }
    });
  }

  function openAdminTopicModal(topicId = null, section='info') {
    if (editorBusy()) return;
    setEditorStatus();
    if (!lab.session.requireAdmin()) return;
    if (topicId && [lab.catalog.getTopic(topicId), lab.catalog.getTopic(topicId)?.revision].some(lab.network.audioUnreadable)) {
      lab.ui.showToast('Tekan Coba lagi untuk membaca rekaman sebelum mengedit topik ini.');
      return;
    }
    lab.audio.stopSample();
    state.editorPage=section;
    state.checkEditor=false;
    discardDraftFile();
    drafts.reset();
    state.editorConflict=false;
    state.adminAudioError = '';
    state.adminFormErrors = {};
    state.csvImportFeedback = null;
    state.csvGuideOpen = false;
    if (topicId) {
      const t = lab.catalog.getTopic(topicId);
      if (!t) return;
      state.adminTopicDraft=draftFromTopic(t.revision || t);
    } else {
      state.adminTopicDraft = {
        id: 'topic-' + crypto.randomUUID(),
        isNew: true,
        title: '',
        accent: state.accents[0] ? state.accents[0].id : 'American',
        level: 'Dasar',
        category: state.categories[0] ? state.categories[0].id : 'Sehari-hari',
        status: 'draft',
        durationSec: 0,
        audioUrl: '',
        audioName: '',
        audioSize: 0,
        audioId: '',
        audioSource: 'upload',
        audioPending: true,
        vocab: [{ word: '', meaning: '' }],
        quiz: [createEmptyQuizQuestion('tebak_kata')],
      };
    }
    editorBase=topicSnapshot(topicId);
    const item=state.adminTopicDraft;
    state.adminTopicModalOpen = true;
    state.adminTopicSnapshot=editorFingerprint();
    offerLocalDraft(topicId,item);
    lab.dialogs.renderModal();
  }

  function closeAdminTopicModal() {
    setEditorStatus();
    discardDraftFile();
    drafts.reset();
    state.editorConflict=false;
    state.adminTopicModalOpen = false;
    state.adminTopicDraft = null;
    state.adminTopicSnapshot = '';
    state.adminAudioError = '';
    state.adminFormErrors = {};
    state.csvImportFeedback = null;
    lab.dialogs.renderModal();
  }

  // Tutup atas permintaan pengguna (latar, tombol X, Batal, Escape):
  // bila ada perubahan belum disimpan, minta konfirmasi dulu.
  function requestCloseAdminTopicModal() {
    if (editorBusy()) return;
    const dirty =
      state.adminTopicDraft &&
      editorFingerprint() !== state.adminTopicSnapshot;
    if (!dirty) {
      closeAdminTopicModal();
      return;
    }
    lab.ui.askConfirm({
      title: 'Buang perubahan?',
      message: 'Perubahan pada topik ini belum disimpan. Kalau ditutup sekarang, perubahan itu hilang.',
      confirmLabel: 'Buang perubahan',
      danger: true,
      onConfirm: closeAdminTopicModal,
    });
  }

  // Unggah berkas ke R2 terlebih dahulu, kemudian simpan referensinya di D1.
  const transfer = { stage: '', error: '', retry: '', checking: null, quick: null };

  function editorBusy() {
    return savingTopic || !!lab.inventory.writing || !!transfer.checking;
  }

  function updateEditorStatus() {
    const editor = document.getElementById('topic-editor');
    const status = document.getElementById('editor-transfer');
    if (!editor || !status) return;
    const busy = editorBusy();
    editor.setAttribute('aria-busy', String(busy));
    editor.querySelectorAll('header,nav,.ll-form,footer').forEach(el => el.inert = busy);
    const text = transfer.stage || transfer.error;
    status.hidden = !text;
    status.setAttribute('role', transfer.error ? 'alert' : 'status');
    status.innerHTML = text ? `${ai(busy ? 'loader-circle' : 'circle-alert')}
      <span>${escapeHtml(text)}</span>
      ${transfer.error && transfer.retry ? `<button type="button" data-lab-click="${bind(8, function(event) { retryEditorSave() })}">${lab.network.connection.mode === 'offline' ? 'Pulihkan' : 'Coba lagi'}</button>` : ''}` : '';
    lab.ui.refreshIcons();
  }

  function setEditorStatus(stage = '', error = '', retry = '') {
    Object.assign(transfer, { stage, error, retry });
    updateEditorStatus();
  }

  function retryEditorSave() {
    if (editorBusy()) return;
    if (lab.network.connection.mode === 'offline') {
      lab.network.setConnection('normal');
      setEditorStatus();
      lab.ui.showToast('Koneksi simulasi pulih. Periksa materi sebelum menerbitkan.');
    } else if (transfer.retry) saveAdminTopic(null, transfer.retry);
  }

  function canChangePublication() {
    if (!lab.network.disconnected()) return true;
    lab.ui.showToast('Koneksi terputus. Status terbit belum berubah.');
    return false;
  }

  async function beforeWrite() {
    if (lab.network.connection.mode === 'slow') await new Promise(resolve => setTimeout(resolve, lab.network.demoLatency()));
    if (lab.network.disconnected()) throw new Error('offline');
  }

  function readRecordingDuration(file) {
    return new Promise((resolve, reject) => {
      const probe = new Audio();
      const url = URL.createObjectURL(file);
      const done = () => {
        clearTimeout(timer);
        const duration = probe.duration;
        probe.onloadedmetadata = probe.onerror = null;
        probe.removeAttribute('src');
        URL.revokeObjectURL(url);
        if (Number.isFinite(duration) && duration > 0) resolve(Math.max(1, Math.round(duration)));
        else reject(new Error('invalid-recording'));
      };
      const timer = setTimeout(done, 12000);
      probe.preload = 'metadata';
      probe.onloadedmetadata = probe.onerror = done;
      probe.src = url;
    });
  }

  async function handleDraftAudioFile(file) {
    const d = state.adminTopicDraft;
    if (!file || !d || editorBusy() || !lab.session.isAdminUser()) return;
    const err = validateAudioFile(file);
    if (err) { state.adminAudioError = err; lab.dialogs.renderModal(); return; }
    transfer.checking = file;
    state.adminAudioError = '';
    setEditorStatus('Memeriksa ' + file.name + '…');
    try {
      const duration = await readRecordingDuration(file);
      if (d !== state.adminTopicDraft || !lab.session.isAdminUser()) return;
      const url = URL.createObjectURL(file);
      discardDraftFile();
      draftFile = file;
      Object.assign(d, {
        audioId: '', audioMissing: false, audioUrl: url, audioName: file.name,
        durationSec: duration, audioSize: file.size, audioSource: 'upload', audioPending:false,
      });
      if (state.adminFormErrors) delete state.adminFormErrors.audio;
    } catch (error) {
      state.adminAudioError = d.audioUrl ? 'File baru tidak dapat diputar. Rekaman sebelumnya tetap dipakai.' :
        'File tidak dapat diputar. Pilih rekaman lain.';
    } finally {
      transfer.checking = null;
      setEditorStatus();
      if (d === state.adminTopicDraft) {
        lab.dialogs.renderModal();
        document.getElementById('choose-recording')?.focus?.({preventScroll:true});
      }
    }
  }

  function undoRecording() {
    const d=state.adminTopicDraft;
    if (!d || !draftFile || editorBusy()) return;
    const topic=lab.catalog.getTopic(d.id);
    const original=topic?.revision || topic;
    discardDraftFile();
    const audioId=original?.audioId || '';
    Object.assign(d, {
      audioId, audioUrl:audioId ? audioPath(audioId) : '',
      audioName:original?.audioName || '',audioSize:original?.audioSize || 0,
      durationSec:original?.durationSec || 0,audioMissing:!!original?.audioMissing,
      audioPending:!audioId && !original?.audioMissing
    });
    state.adminAudioError='';
    lab.dialogs.renderModal();
    document.getElementById('choose-recording')?.focus();
  }

  // The picker and drop zone share file checks, preview and the same save transaction.
  listen(document, 'dragover', e => {
    const zone=e.target.closest?.('#recording-drop');
    if (!zone) return;
    e.preventDefault();
    zone.classList.add('dragover');
  });
  listen(document, 'dragleave', e => {
    const zone=e.target.closest?.('#recording-drop');
    if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove('dragover');
  });
  listen(document, 'drop', e => {
    const zone=e.target.closest?.('#recording-drop');
    if (!zone) return;
    e.preventDefault();
    zone.classList.remove('dragover');
    const files=e.dataTransfer?.files;
    if (files?.length===1) handleDraftAudioFile(files[0]);
    else {
      state.adminAudioError='Pilih satu file untuk setiap topik.';
      lab.dialogs.renderModal();
    }
  });

  function triggerQuickUpload(topicId) {
    if (transfer.quick) { lab.ui.showToast('Tunggu sampai rekaman sebelumnya selesai diproses.'); return; }
    if (!lab.session.requireAdmin()) return;
    const topic = lab.catalog.getTopic(topicId);
    if (lab.network.audioUnreadable(topic) || lab.network.audioUnreadable(topic?.revision)) {
      lab.ui.showToast('Tekan Coba lagi sebelum mengganti rekaman.');
      return;
    }
    lab.audio.stopSample();
    if(topic?.revision){openAdminTopicModal(topicId,'audio');lab.ui.showToast('Lanjutkan unggahan di revisi tersimpan.');return;}
    const pick = () => {
      state.quickUploadTopicId = topicId;
      lab.dialogs.renderModal();
      const input = document.getElementById('quick-mp3-input');
      if (input) {
        input.value = '';
        input.click();
      }
    };
    if (topic && topic.audioUrl) {
      lab.ui.askConfirm({
        title: 'Ganti rekamannya?',
        message: `Rekaman "${topic.title}" yang sekarang akan diganti file baru.`,
        confirmLabel: 'Ya, ganti rekaman',
        onConfirm: pick,
      });
      return;
    }
    pick();
  }

  listen(document.getElementById('quick-mp3-input'), 'change', (e) => {
    const file = e.target.files?.[0];
    const topic = lab.catalog.getTopic(state.quickUploadTopicId);
    if (!file || !topic || !lab.session.isAdminUser() || transfer.quick) return;
    const err = validateAudioFile(file);
    if (err) { lab.ui.showToast(err); return; }
    saveQuickRecording(topic, file);
  });

  async function saveQuickRecording(topic, file) {
    if (!lab.session.isAdminUser() || transfer.quick || !topic) return;
    const problem=validateAudioFile(file);
    if (problem) { lab.ui.showToast(problem); return; }
    const userId=state.currentUserId;
    const old=structuredClone(topic);
    const active=()=>{
      const current=lab.catalog.getTopic(old.id);
      if(!lab.session.isAdminUser() || state.currentUserId!==userId) return false;
      if(!current || JSON.stringify(current)!==JSON.stringify(old)) {
        lab.ui.showToast('Topik ini berubah saat unggahan berlangsung. Periksa kembali rekamannya.');
        return false;
      }
      topic=current;
      return true;
    };
    if(!active()) return;
    const setStatus = message => {
      transfer.quick = message;
      const box = document.getElementById('quick-transfer');
      if (box) { box.hidden = !message; box.textContent = message || ''; }
    };
    let id;
    try {
      setStatus('Memeriksa ' + file.name + '…');
      const duration = await readRecordingDuration(file);
      if (!active()) return;
      setStatus('Mengunggah · ' + file.name + ' · ' + formatBytes(file.size));
      await beforeWrite();
      setStatus('Mengunggah ' + file.name + '…');
      id = await lab.inventory.saveRecording(file);
      while(lab.inventory.writing) await lab.inventory.writing;
      if (!active() || lab.network.disconnected()) {
        setStatus('Membersihkan unggahan yang dibatalkan…');
        await lab.inventory.releaseRecording({ audioId: id });
        if (lab.network.disconnected()) throw new Error('offline');
        return;
      }
      Object.assign(topic, {audioId:id, audioMissing:false, audioPending:false,
        audioUrl:audioPath(id), audioName:file.name, audioSize:file.size,
        audioSource:'upload', durationSec:duration, updatedAt:Date.now()});
      if (!await lab.inventory.saveCatalog('topics',topic.id)) {
        setStatus('Membersihkan unggahan yang dibatalkan…');
        await lab.inventory.releaseRecording({audioId:id});
        return;
      }
      const cleanup = lab.inventory.releaseRecording(old);
      render();
      lab.ui.showToast(`Rekaman tersimpan untuk “${topic.title}”.`);
      await cleanup;
    } catch (error) {
      if (!active()) return;
      if (error.message === 'invalid-recording') {
        lab.ui.showToast(old.audioId?'File tidak bisa diputar. Rekaman lama tetap dipakai.':'File tidak bisa diputar. Pilih rekaman lain.');
        return;
      }
      if (state.view === 'admin' && !lab.ui.isAnyModalOpen()) {
        openAdminTopicModal(topic.id, 'audio');
        await handleDraftAudioFile(file);
        if (state.adminTopicDraft?.id === topic.id && draftFile === file) {
          setEditorStatus('', lab.network.disconnected() ?
            'Unggahan tertunda. Pulihkan koneksi atau simpan draf lokal.' :
            'Rekaman belum tersimpan. File tetap dipilih. Periksa koneksi dan coba lagi.', topic.status);
        }
      } else lab.ui.showToast('Rekaman belum tersimpan. Coba unggah lagi.');
    } finally {
      setStatus(null);
    }
  }

  const editorSections=[
    ['info','Informasi','file-text'],['audio','Audio','audio-lines'],['words','Kosakata','book-open'],
    ['quiz','Kuis','list-checks'],['preview','Periksa','list-checks']
  ];

  function editorFingerprint() {
    // Durasi hasil pembacaan metadata bisa tiba bersamaan dengan klik Simpan.
    const {durationSec,...fields}=state.adminTopicDraft||{};
    return JSON.stringify(fields);
  }

  function draftFromTopic(t) {
    const d=JSON.parse(JSON.stringify(t));
    delete d.revision;
    if (d.untitled) d.title='';
    if(!d.quiz.length) d.quiz.push(createEmptyQuizQuestion());
    return d;
  }

  function editorErrors(errors) {
    return {info:errors.title,audio:errors.audio,words:errors.vocab,
      quiz:errors.quizGeneral || (errors.quiz?'Periksa pertanyaan, pilihan, dan kunci jawaban.':'')};
  }

  function gotoEditor(section,invalid=false) {
    if (!state.adminTopicDraft) return;
    state.editorPage=section;
    if (state.checkEditor) state.adminFormErrors=collectTopic(state.adminTopicDraft).errors;
    lab.dialogs.renderModal();
    const scroller=document.querySelector('#topic-editor [data-preserve-scroll]');
    if(scroller) scroller.scrollTop=0;
    const tab=document.getElementById('editor-nav-'+section);
    tab?.scrollIntoView({inline:'nearest',block:'nearest'});
    const bad=invalid && document.querySelector('#topic-editor [aria-invalid="true"]');
    if (bad) { bad.focus({preventScroll:true});bad.scrollIntoView({block:'nearest'}); }
    else tab?.focus({preventScroll:true});
  }

  function collectTopic(d) {
    const errors = {};
    if (!d.title.trim()) errors.title = 'Judul topik harus diisi.';

    const vocabPartial = (d.vocab || []).some(
      (v) => Boolean((v.word || '').trim()) !== Boolean((v.meaning || '').trim())
    );
    if (vocabPartial) {
      errors.vocab = 'Lengkapi kata dan artinya, atau hapus baris yang belum selesai.';
    }
    const cleanVocab = (d.vocab || [])
      .map((v) => ({ word: (v.word || '').trim(), meaning: (v.meaning || '').trim() }))
      .filter((v) => v.word && v.meaning);

    const quizErrors = {};
    const cleanQuiz = (d.quiz || []).map((q, qIdx) => {
      const qe = {};
      if (!(q.prompt || '').trim()) qe.prompt = 'Pertanyaannya harus diisi.';
      let options;
      if (q.type === 'benar_salah') {
        options = ['Benar', 'Salah'];
      } else {
        options = (q.options || ['', '', '']).map((o) => (o || '').trim());
        const emptyIdx = options
          .map((o, i) => (o ? -1 : i))
          .filter((i) => i >= 0);
        if (emptyIdx.length) {
          qe.options = `Pilihan ${emptyIdx.map((i) => String.fromCharCode(65 + i)).join(', ')} belum diisi.`;
          qe.emptyOptions = emptyIdx;
        }
      }
      if(!qe.options && (options.length!==(q.type==='benar_salah'?2:3) ||
        new Set(options.map(o=>o.toLowerCase())).size!==options.length))
        qe.options='Isi setiap pilihan dengan jawaban yang berbeda.';
      if(!Number.isInteger(q.answer) || q.answer<0 || q.answer>=options.length)
        qe.options='Pilih satu kunci jawaban.';
      if (Object.keys(qe).length) quizErrors[qIdx] = qe;
      return {
        ...(q.type==='paham_inti' && q.focus ? {focus:q.focus}:{}),
        type: q.type,
        prompt: (q.prompt || '').trim(),
        options,
        answer: Math.min(options.length - 1, Math.max(0, Number(q.answer) || 0)),
      };
    });
    if (!cleanQuiz.length) errors.quizGeneral = 'Isi paling sedikit 1 soal kuis.';
    if (Object.keys(quizErrors).length) errors.quiz = quizErrors;

    const stored=!!d.audioId && d.audioUrl===audioPath(d.audioId);
    const local=d===state.adminTopicDraft && draftFile && d.audioUrl?.startsWith('blob:');
    const audioUrl=stored || local ? d.audioUrl : '';
    if (!audioUrl) errors.audio='Unggah rekaman untuk menerbitkan topik.';
    else if (!(d.durationSec>0)) errors.audio='Durasi tidak terbaca. Pilih ulang rekaman.';
    return {errors, cleanQuiz,cleanVocab,audioUrl,
      audioName:audioUrl?d.audioName:'',audioSize:audioUrl?d.audioSize:0};
  }

  function canPublish(t) {
    if(!t || !hasAudio(t) || t.untitled || !t.title.trim() || !t.quiz.length) return false;
    if (completeQuizCount(t)!==t.quiz.length) return false;
    if(t.vocab.some(v=>Boolean(v.word?.trim())!==Boolean(v.meaning?.trim()))) return false;
    return !!t.audioId && t.durationSec>0;
  }

  // Pratinjau editor tidak menulis ke katalog, ke IndexedDB, atau ke riwayat.
  function previewDraft() {
    const d=state.adminTopicDraft;
    if(!d || !lab.session.requireAdmin() || savingTopic) return;
    const {errors,cleanQuiz,cleanVocab,audioUrl}=collectTopic(d);
    if(Object.keys(errors).length) {
      state.checkEditor=true;
      state.adminFormErrors=errors;
      gotoEditor('preview');
      return;
    }
    state.adminScroll=window.scrollY||0;
    state.editorPreview=normalizeTopic({
      ...d,id:'preview-'+d.id,status:'draft',quiz:cleanQuiz,vocab:cleanVocab,audioUrl,
      audioSource:'upload',audioMissing:false,audioPending:false
    });
    state.adminTopicModalOpen=false;
    lab.navigation.openTopic(state.editorPreview.id,true);
    window.scrollTo?.(0,0);
  }

  async function saveAdminTopic(ev,mode,approvedQuiz=null) {
    ev?.preventDefault();
    const d=state.adminTopicDraft;
    if(!d || !lab.session.requireAdmin() || editorBusy()) return;
    if(editorBase!==topicSnapshot(d.id)) state.editorConflict=true;
    if(state.editorConflict && !lab.network.disconnected()) {
      lab.ui.askConfirm({
        title:'Simpan sebagai salinan?',
        message:'Versi di server sudah berubah. Simpan isianmu sebagai topik baru agar kedua versi tetap tersedia.',
        confirmLabel:'Simpan salinan draf',
        onConfirm:()=>{
          if(d!==state.adminTopicDraft) return;
          d.id='topic-'+crypto.randomUUID();
          d.isNew=true;
          editorBase=undefined;
          state.editorConflict=false;
          return saveAdminTopic(null,'draft');
        }
      });
      return;
    }
    setEditorStatus();
    const publishing=(mode||d.status)==='published';
    const {errors,cleanQuiz,cleanVocab,audioUrl,audioName,audioSize}=collectTopic(d);
    if(publishing && Object.keys(errors).length) {
      state.adminFormErrors=errors;
      state.checkEditor=true;
      const sections=editorErrors(errors);
      gotoEditor(Object.keys(sections).find(key=>sections[key]),true);
      return;
    }
    state.adminFormErrors={};
    const old=lab.catalog.getTopic(d.id);
    const changed=old && quizSignature(old.quiz)!==quizSignature(cleanQuiz);
    const checkResults=publishing && changed && !lab.network.disconnected() &&
      approvedQuiz!==quizSignature(cleanQuiz);
    let affected=checkResults && (old.status==='published' || state.guestData.history.some(h=>h.topicId===old.id));
    // Previously unpublished drafts need no warning unless learners already have scores.
    if(checkResults && !affected) {
      const before=editorFingerprint();
      savingTopic=true;
      updateEditorStatus();
      try {
        affected=(await lab.call('/admin/topics/'+old.id+'/activity')).hasAttempts;
      } catch {
        affected=true;
      } finally {
        savingTopic=false;
        updateEditorStatus();
      }
      if(state.adminTopicDraft!==d || before!==editorFingerprint() || old!==lab.catalog.getTopic(d.id)) {
        setEditorStatus('', 'Isi topik berubah. Periksa kembali sebelum menyimpan.');
        return;
      }
    }
    if (affected) {
      lab.ui.askConfirm({
        title:'Terbitkan perubahan kuis?',
        message:'Riwayat nilai lama tetap ada. Pelajar perlu mengerjakan kuis versi baru untuk lulus lagi. Kuis yang belum selesai harus dimulai ulang.',
        confirmLabel:'Terbitkan kuis baru',
        onConfirm: async () => {
          lab.dialogs.renderModal();
          if (state.adminTopicDraft===d) return saveAdminTopic(null,'published',quizSignature(cleanQuiz));
        }
      });
      return;
    }
    const quizVersion=(old?.quizVersion||1)+(changed?1:0);
    let audioId=d.audioId||'';
    const snapshot=editorFingerprint();
    const userId=state.currentUserId;
    if (!publishing && lab.network.disconnected()) {
      savingTopic=true;
      setEditorStatus('Menyimpan draf di browser…');
      try {
        await drafts.save(userId,old?.id,{draft:d,file:draftFile,revision:lab.inventory.catalogSnapshot.revision,
          base:editorBase});
        state.adminTopicSnapshot=editorFingerprint();
        setEditorStatus('', 'Draf tersimpan di perangkat ini. Simpan lagi setelah tersambung agar masuk ke katalog.');
      } catch {
        setEditorStatus('', 'Draf belum tersimpan. Periksa ruang penyimpanan browser.');
      } finally { savingTopic=false; updateEditorStatus(); }
      return;
    }
    let newId='';
    savingTopic=true;
    try {
      if (draftFile) {
        setEditorStatus('Mengunggah · ' + draftFile.name + ' · ' + formatBytes(draftFile.size));
        await beforeWrite();
        newId=await lab.inventory.saveRecording(draftFile);
        audioId=newId;
      }
      setEditorStatus(publishing ? 'Menyimpan dan menerbitkan topik…' : 'Menyimpan draf…');
      await beforeWrite();
      if (state.adminTopicDraft!==d || editorFingerprint()!==snapshot || lab.catalog.getTopic(d.id)!==old ||
          userId!==state.currentUserId || !lab.session.isAdminUser()) {
        if (newId) lab.inventory.releaseRecording({audioId:newId});
        setEditorStatus('', 'Isi topik atau akun berubah. Periksa kembali sebelum menyimpan.');
        return;
      }
      setEditorStatus();
    } catch(error) {
      if(newId) lab.inventory.releaseRecording({audioId:newId});
      setEditorStatus('',lab.network.disconnected()
        ? 'Koneksi terputus. Materi belum terbit. Isian tetap ada, kamu bisa menyimpan draf lokal.'
        : (error.message || 'Penyimpanan gagal. Isian tetap ada.'),
        publishing ? 'published' : 'draft');
      return;
    } finally {
      savingTopic=false;
      updateEditorStatus();
    }

    const missing=!audioId && !!d.audioMissing;
    const topic=normalizeTopic({
      id:d.id,title:d.title.trim()||'Draf tanpa judul',untitled:!d.title.trim(),
      accent:d.accent,level:d.level,category:d.category,status:publishing?'published':'draft',
      durationSec:d.durationSec||0,audioUrl,audioId,audioName,audioSize,audioSource:'upload',
      audioMissing:missing,audioPending:!audioId && !missing,
      quizVersion,quiz:cleanQuiz,
      vocab:publishing?cleanVocab:d.vocab.map(v=>({word:v.word||'',meaning:v.meaning||''})),
      createdAt:d.createdAt||Date.now(),updatedAt:Date.now()
    });
    const revision=old && !publishing && (old.status==='published'||old.revision);
    
    if(revision) {
      state.topics[state.topics.indexOf(old)]={...old,revision:topic,updatedAt:topic.updatedAt};
    } else if(old) state.topics[state.topics.indexOf(old)]=topic;
    else state.topics.unshift(topic);
    if (!await lab.inventory.saveCatalog('topics',topic.id)) {
      if (newId) lab.inventory.releaseRecording({audioId:newId});
      setEditorStatus('',lab.inventory.catalogError || 'Materi belum tersimpan. Coba lagi.',publishing?'published':'draft');
      return;
    }
    if(window.indexedDB) drafts.clear().catch(()=>{
      lab.ui.showToast('Materi sudah disimpan. Salinan lokal masih ada di perangkat ini.');
    });
    if (changed && !revision) lab.quiz.dropPauses(r=>r.topic===topic.id);
    lab.inventory.releaseRecording(old);
    closeAdminTopicModal();
    if(state.view==='admin') {
      if(state.adminTab!=='topics' || !lab.topics.getAdminFilteredTopics().some(t=>t.id===topic.id)) lab.topics.resetAdminFilters(false);
      state.adminTab='topics';
      state.adminSort='diubah';
    }
    render();
    lab.ui.showToast(publishing?'Topik sudah terbit di katalog.':revision?'Revisi tersimpan. Materi sebelumnya tetap utuh.':'Draf tersimpan.');
  }

  return {
    undoRecording, canChangePublication, canPublish, collectTopic, discardDraftFile,
    editorBusy, editorErrors, editorFingerprint, editorSections, gotoEditor, handleDraftAudioFile,
    openAdminTopicModal, previewDraft, requestCloseAdminTopicModal, saveAdminTopic,
    saveQuickRecording, transfer, triggerQuickUpload, updateEditorStatus,
    get draftFile() { return draftFile; }
  };
}
