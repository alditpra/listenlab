import { hasAudio } from '../shared/model.js';
export function createNavigation(lab) {
  const { render, state } = lab;
  // Fokus layar baru berpindah ke judul. Saat kembali, cari pemicu asli
  // di daftar yang mungkin sudah berganti urutan atau berkurang.
  let lastScreen = '';
  let catalogReturn = null;
  let practiceOrder = [];

  function rememberCatalog(trigger) {
    const el = trigger || document.activeElement;
    catalogReturn = {
      y: window.scrollY || 0,
      key: el?.closest?.('#app') ? lab.ui.focusKeyOf(el) : '',
      id:el?.closest?.('[data-topic-id]')?.dataset.topicId,
      top:el?.closest?.('[data-topic-id]')?.getBoundingClientRect().top
    };
  }

  function orientScreen(app,cap) {
    const previous=lastScreen;
    const changed=previous!==state.view;
    lastScreen=state.view;
    const heading=app.querySelector(state.view==='quiz'?'#quiz-body h2':'h1');
    const title=state.view==='quiz' ? 'Kuis · '+lab.catalog.getTopic()?.title :
      state.view==='result' ? 'Hasil · '+state.resultTopic?.title : heading?.textContent.trim();
    document.title=(title?title+' · ':'')+'ListenLab';
    if (lab.ui.isAnyModalOpen()) return;
    if (!changed || !previous) { lab.ui.restoreFocus(cap); return; }
    if (state.view==='home' && catalogReturn) {
      const origin=catalogReturn;
      catalogReturn=null;
      window.scrollTo?.(0,origin.y);
      const rows=[...app.querySelectorAll('[data-topic-id]')];
      const row=rows.find(x=>x.dataset.topicId===origin.id);
      if (row && Number.isFinite(origin.top)) {
        window.scrollBy?.(0,row.getBoundingClientRect().top-origin.top);
      }
      let trigger=[...app.querySelectorAll('button')].find(el=>!el.disabled &&
        el.getClientRects().length && lab.ui.focusKeyOf(el)===origin.key);
      if (!trigger && origin.id) trigger=(row || rows.find(x=>x.getBoundingClientRect().top>=70))?.querySelector('.topic-card-link');
      if (trigger) {
        trigger.focus({preventScroll:true});
        const rect=trigger.getBoundingClientRect();
        if (!trigger.closest('#catalog-topbar') && (rect.top<64 || rect.bottom>window.innerHeight)) trigger.scrollIntoView({block:'nearest'});
        return;
      }
      if (origin.y>0) {
        const card=rows.find(x=>x.getBoundingClientRect().top>=70)?.querySelector('.topic-card-link');
        if (card) { card.focus({preventScroll:true}); return; }
      }
    }
    window.scrollTo?.(0,0);
    if (heading) {
      heading.setAttribute('tabindex','-1');
      heading.focus({preventScroll:true});
    }
  }

  function skipToTopics() {
    const list=document.getElementById('catalog-results');
    if (!list) return;
    (list.querySelector('[data-topic-button]') || list).focus({preventScroll:true});
    list.scrollIntoView({block:'start'});
  }

  function showMoreTopics() {
    const first=state.homeVisibleCount;
    state.homeVisibleCount+=lab.catalog.HOME_PAGE_SIZE;
    lab.network.paintCatalog();
    const button=document.querySelectorAll('#catalog-results .topic-card-link')[first];
    button?.focus({preventScroll:true});
    button?.closest('article')?.scrollIntoView({block:'nearest'});
  }

  function goHome() {
    lab.quiz.checkpointQuiz();
    lab.audio.releasePlayer();
    state.quizInProgress = false;
    state.view = 'home';
    state.topicId = null;
    state.previewMode = false;
    state.resultTopic=null;
    lab.inventory.applyDeferredCatalog();
    state.filterDrawerOpen = false;
    render();
  }

  function exitPreview() {
    lab.audio.releasePlayer();
    state.previewMode = false;
    state.topicId = null;
    state.view = lab.session.isAdminUser() ? 'admin' : 'home';
    if(state.view==='admin') {
      if(state.editorPreview && state.adminTopicDraft) state.adminTopicModalOpen=true;
      else state.adminTab='topics';
    }
    state.editorPreview=null;
    render();
    window.scrollTo?.(0,state.adminScroll||0);
  }

  function toggleAdminMode() {
    if (state.view !== 'admin' && !lab.session.requireAdmin()) return;
    lab.audio.stopSample();
    lab.audio.releasePlayer();
    state.filterDrawerOpen = false;
    state.previewMode = false;
    if (state.view === 'admin') {
      state.view = 'home';
    } else {
      state.view = 'admin';
      state.topicId = null;
    }
    render();
    if(state.view==='admin' && state.adminTab==='users') lab.directory.openDirectory();
  }

  function resetAllFilters() {
    state.filterAccent = 'Semua';
    state.filterLevel = 'Semua';
    state.filterCategory = 'Semua';
    state.filterStatus = 'Semua';
    state.openFilterGroup = 'auto';
    state.searchQuery = '';
    lab.home.refreshFilteredList();
  }

  function openTopic(id, preview = false, {directly=false, historyEntry=false, trigger=null}={}) {
    if(!preview) lab.inventory.applyDeferredCatalog();
    const topic = lab.catalog.getTopic(id);
    if (!topic) return;
    if (lab.network.audioUnreadable(topic)) { lab.ui.showToast('Rekaman belum bisa dibaca. Tekan Coba lagi di katalog.'); return; }
    if (!hasAudio(topic)) { lab.ui.showToast('Unggah rekaman sebelum membuka latihan.'); return; }
    if (preview && !lab.session.requireAdmin()) return;
    if (!preview && topic.status !== 'published') return;
    if (!preview && state.view==='home') {
      rememberCatalog(trigger);
      practiceOrder=(historyEntry ? lab.catalog.getPublishedTopics() : lab.catalog.getFilteredPublishedTopics()).map(t=>t.id);
    }
    state.vocabModalTopicId = null;
    state.filterDrawerOpen = false;
    state.previewMode = Boolean(preview);
    state.topicId = id;
    state.resultTopic=null;
    state.quizInProgress = false;
    state.quizAnswers=[];
    state.quizItems=[];
    state.selectedAnswer=null;
    state.hasListened = false;
    state.rewindRepeatCount = 0;
    lab.audio.initAudioForTopic(topic);
    state.view = 'player';
    const attempt = preview ? null : lab.quiz.findAttempt(topic);
    if (attempt) {
      lab.quiz.resumeAttempt(topic, attempt);
      if (directly) state.view='quiz';
    }
    render();
  }

  function openRandomTopic() {
    const pub = lab.catalog.getFilteredPublishedTopics();
    const unfinished = pub.filter(t => lab.catalog.topicProgressState(t) !== 'lulus');
    const pool = unfinished.length > 0 ? unfinished : pub;
    if (!pool.length) {
      lab.ui.showToast('Tidak ada topik yang cocok. Ubah saringan dulu.');
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    openTopic(pick.id);
  }

  function getNextPublishedTopic() {
    if (state.previewMode) return null;
    const allowed = new Map(lab.catalog.getFilteredPublishedTopics().map(t=>[t.id,t]));
    const ids = practiceOrder.length ? practiceOrder : [...allowed.keys()];
    const pos=ids.indexOf(state.topicId);
    const pub = [...ids.slice(pos+1), ...ids.slice(0,Math.max(pos,0))]
      .filter(id=>id!==state.topicId && allowed.has(id)).map(id=>allowed.get(id));
    return pub.find(t=>lab.catalog.topicProgressState(t)!=='lulus') || pub[0] || null;
  }

  let fromHistory=null;
  function openVocabModal(topicId, ev) {
    if (ev) ev.stopPropagation();
    const topic = lab.catalog.getTopic(topicId);
    if (!topic || !lab.catalog.progressFor(topic)?.completed) return;
    const scroll=document.querySelector('#modal-root [data-preserve-scroll]');
    fromHistory=state.profileModalOpen?{cap:lab.ui.captureFocus(),y:scroll?.scrollTop||0}:null;
    state.vocabModalTopicId = topicId;
    lab.dialogs.renderModal();
  }

  function closeVocabModal() {
    state.vocabModalTopicId = null;
    lab.dialogs.renderModal();
    if(state.profileModalOpen && fromHistory){
      const scroll=document.querySelector('#modal-root [data-preserve-scroll]');
      if(scroll) scroll.scrollTop=fromHistory.y;
      lab.ui.restoreFocus(fromHistory.cap);
    }
    fromHistory=null;
  }

  return {
    closeVocabModal, exitPreview, getNextPublishedTopic, goHome, openRandomTopic, openTopic,
    openVocabModal, orientScreen, resetAllFilters, showMoreTopics, skipToTopics, toggleAdminMode
  };
}
