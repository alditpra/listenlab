import { request } from './api.js';
import { fragmentEvents } from './events.js';
import { SPEEDS } from './presets.js';
import { SESSION_KEYS } from './shared/storage.js';
import { adminNumber, ai, formatDateTime, formatSpeed, formatTime, getLevelMeta } from './shared/format.js';
import { createState } from './state.js';
import { createUi } from './shared/ui.js';
import { createSession } from './session/auth.js';
import { createProgress } from './session/progress.js';
import { createNetwork } from './shared/connection.js';
import { createCatalog } from './learn/catalog.js';
import { createInventory } from './admin/inventory.js';
import { createDirectory } from './admin/directory.js';
import { createAudio } from './learn/audio.js';
import { createQuiz } from './learn/quiz.js';
import { createNavigation } from './learn/navigation.js';
import { createHome } from './learn/catalog-view.js';
import { createQuizView } from './learn/quiz-view.js';
import { createCsv } from './admin/csv.js';
import { createEditor } from './admin/editor.js';
import { createEditorView } from './admin/editor-view.js';
import { createTopics } from './admin/topics.js';
import { createMetadata } from './admin/metadata.js';
import { createAdmin } from './admin/dashboard.js';
import { createDialogs } from './shared/dialogs.js';
import { createBackup } from './admin/backup.js';
import { createShortcuts } from './shared/shortcuts.js';

// One instance per Svelte mount. Features share state and use explicit feature methods.
export function createLab(show) {
  const state=createState();
  const call = (path, method, data) => request(path, method, data, state.currentUserId);
  const listeners = [];

  function listen(el, event, cb, options) {
    el.addEventListener(event, cb, options);
    listeners.push(() => el.removeEventListener(event, cb, options));
  }

  const {bind,attachHandlers,clearBindings} = fragmentEvents();
  const lab={ state, bind, listen, render, call, attachHandlers };
  lab.ui = createUi(lab);
  lab.session = createSession(lab);
  lab.progress = createProgress(lab);
  lab.network = createNetwork(lab);
  lab.catalog = createCatalog(lab);
  lab.inventory = createInventory(lab);
  lab.directory = createDirectory(lab);
  lab.audio = createAudio(lab);
  lab.quiz = createQuiz(lab);
  lab.navigation = createNavigation(lab);
  lab.home = createHome(lab);
  lab.quizView = createQuizView(lab);
  lab.csv = createCsv(lab);
  lab.editor = createEditor(lab);
  lab.editorView = createEditorView(lab);
  lab.topics = createTopics(lab);
  lab.metadata = createMetadata(lab);
  lab.admin = createAdmin(lab);
  lab.dialogs = createDialogs(lab);
  lab.backup = createBackup(lab);
  createShortcuts(lab);

  function render() {
    if (destroyed || !lab.inventory.catalogSnapshot) return;
    const app = document.getElementById('app');
    if (!app) return;

    const cap = lab.ui.captureFocus();

    lab.topics.adminRailObserver?.disconnect();
    lab.home.filterRailObserver?.disconnect();
    if(state.view!=='admin')lab.topics.selectionObserver?.disconnect();
    if (state.view === 'admin' && !lab.session.isAdminUser()) state.view='home';
    if (['player','quiz','result'].includes(state.view) && !lab.catalog.getTopic() && !(state.view==='result' && state.resultTopic)) state.view='home';
    show(controller);

    lab.dialogs.renderModal();
    const rail = document.getElementById('topic-filters');
    if (rail) {
      lab.home.syncFilterRail();
      lab.home.filterRailObserver?.observe(rail);
    }
    if (state.view === 'player' || state.view === 'quiz') lab.audio.updatePlaybackUi();
    if(state.view==='admin') {
      lab.topics.syncAdminTable();
      lab.topics.syncAdminRail();
      const adminRail=document.querySelector('.ll-side');
      if (adminRail) lab.topics.adminRailObserver?.observe(adminRail);
      const nav=document.querySelector('.ll-nav');
      const current=nav?.querySelector('[aria-current]');
      if(nav && current && nav.scrollWidth>nav.clientWidth) nav.scrollLeft=Math.max(0,current.offsetLeft-nav.clientWidth/2+current.offsetWidth/2);
    }

    // Bila modal terbuka, renderModal yang mengatur fokus;
    // selain itu kembalikan fokus ke kontrol yang sama (cari, filter, kuis, tab).
    lab.navigation.orientScreen(app,cap);
  }

  listen(window, 'pagehide', () => {
    lab.quiz.checkpointQuiz();
    lab.audio.stopAllAudio(false);
  });

  listen(window, 'beforeunload', e => {
    lab.quiz.checkpointQuiz();
    if (lab.editor.editorBusy() || lab.editor.transfer.quick || (state.adminTopicDraft && lab.editor.editorFingerprint()!==state.adminTopicSnapshot) ||
        (state.accentModalOpen && JSON.stringify(state.accentDraft)!==state.accentSnapshot) ||
        (state.categoryModalOpen && JSON.stringify(state.categoryDraft)!==state.categorySnapshot) ||
        (!lab.quiz.pauseSaved && lab.quiz.paused.length>0) || lab.progress.failedSaves.size) {
      e.preventDefault();
      e.returnValue=true;
    }
  });
  let destroyed = false;
  // Public bindings consumed by the Svelte screens, grouped by feature.
  const controller = {
    SESSION_KEYS, SPEEDS, adminNumber, ai, formatSpeed, formatTime, getLevelMeta, state,
    formatDateTime,
    adminNames: lab.admin.adminNames, adminPages: lab.admin.adminPages, goAdmin: lab.admin.goAdmin,
    renderAdminSummaryTab: lab.admin.renderAdminSummaryTab,
    applySlowNudge: lab.audio.applySlowNudge, audioErrorPanel: lab.audio.audioErrorPanel,
    forward5: lab.audio.forward5, playSymbols: lab.audio.playSymbols,
    playbackLabel: lab.audio.playbackLabel, previewSeek: lab.audio.previewSeek,
    restartAudio: lab.audio.restartAudio, rewind5: lab.audio.rewind5, seekTo: lab.audio.seekTo,
    setSpeedIndex: lab.audio.setSpeedIndex, stopSample: lab.audio.stopSample,
    togglePlay: lab.audio.togglePlay, 
    backToPlayer: lab.quiz.backToPlayer, continueQuiz: lab.quiz.continueQuiz,
    listenAgain: lab.quiz.listenAgain, nextQuestion: lab.quiz.nextQuestion,
    restartQuizFromPlayer: lab.quiz.restartQuizFromPlayer, startQuiz: lab.quiz.startQuiz,
    submitQuizAnswer: lab.quiz.submitQuizAnswer,
    catalogWide: lab.home.catalogWide, openFilters: lab.home.openFilters,
    renderCatalog: lab.home.renderCatalog, renderFilterGroups: lab.home.renderFilterGroups,
    renderTopHeader: lab.home.renderTopHeader, renderTopicSearch: lab.home.renderTopicSearch,
    updateSearch: lab.home.updateSearch,
    connection: lab.network.connection, renderNotice: lab.network.renderNotice,
    setConnection: lab.network.setConnection, testConnection: lab.network.testConnection,
    dismissGuestBanner: lab.session.dismissGuestBanner, getCurrentUser: lab.session.getCurrentUser,
    logout: lab.session.logout, openAuth: lab.session.openAuth, openProfile: lab.session.openProfile,
    saveProfileName: lab.session.saveProfileName, submitAuth: lab.session.submitAuth,
    duplicateAdminTopic: lab.topics.duplicateAdminTopic,
    renderAdminTopicsTab: lab.topics.renderAdminTopicsTab,
    toggleTopicStatus: lab.topics.toggleTopicStatus,
    exitPreview: lab.navigation.exitPreview, getNextPublishedTopic: lab.navigation.getNextPublishedTopic,
    goHome: lab.navigation.goHome, openTopic: lab.navigation.openTopic,
    resetAllFilters: lab.navigation.resetAllFilters, skipToTopics: lab.navigation.skipToTopics,
    toggleAdminMode: lab.navigation.toggleAdminMode,
    failedSaves: lab.progress.failedSaves, retrySave: lab.progress.retrySave,
    syncAttempts: lab.progress.syncAttempts,
    getAccentMeta: lab.catalog.getAccentMeta, getActiveFilterCount: lab.catalog.getActiveFilterCount,
    getTopic: lab.catalog.getTopic, getPublishedTopics:lab.catalog.getPublishedTopics,
    openAccentModal: lab.metadata.openAccentModal, openCategoryModal: lab.metadata.openCategoryModal,
    renderAdminAccentsTab: lab.metadata.renderAdminAccentsTab,
    renderAdminCategoriesTab: lab.metadata.renderAdminCategoriesTab,
    saveCategoryDraft: lab.metadata.saveCategoryDraft,
    openAdminTopicModal: lab.editor.openAdminTopicModal, saveAdminTopic: lab.editor.saveAdminTopic,
    saveQuickRecording: lab.editor.saveQuickRecording, transfer: lab.editor.transfer,
    renderAdminBackup: lab.backup.renderAdminBackup,
    renderAdminUsersTab: lab.directory.renderAdminUsersTab, loadDirectory: lab.directory.loadDirectory,
    watchDirectory: lab.directory.watchDirectory, searchDirectory: lab.directory.searchDirectory,
    filterDirectory: lab.directory.filterDirectory, changeUserRole: lab.directory.changeUserRole,
    resetUserProgress: lab.directory.resetUserProgress,
    deleteUserAccount: lab.directory.deleteUserAccount,
    renderQuizBody: lab.quizView.renderQuizBody,
    renderQuizProgress: lab.quizView.renderQuizProgress,
    renderBaseModal: lab.dialogs.renderBaseModal, renderModal: lab.dialogs.renderModal,
    renderTopicEditor: lab.editorView.renderTopicEditor,
    toggleTheme: lab.ui.toggleTheme, refreshIcons: lab.ui.refreshIcons,
    get pauseSaved() { return lab.quiz.pauseSaved; },
    cancelSeek() { if (lab.audio.pendingSeek) lab.audio.seekTo(lab.audio.pendingSeek.origin); },
    finishSeek(v) { if (lab.audio.pendingSeek) lab.audio.seekTo(v); },
    async start() {
      lab.ui.refreshIcons();
      await lab.inventory.bootstrap();
      if (destroyed) return;
      render();
      await lab.progress.syncAttempts();
    },
    destroy() {
      destroyed = true;
      lab.directory.cancelDirectory();
      lab.quiz.checkpointQuiz();
      lab.audio.releasePlayer();
      lab.audio.stopSample();
      lab.editor.discardDraftFile();
      for (const off of listeners) off();
      for (const observer of [lab.topics.adminRailObserver,lab.home.filterRailObserver,lab.topics.selectionObserver]) observer?.disconnect();
      for (const timer of [lab.network.connection.catalogTimer,lab.network.connection.searchTimer,lab.ui.toastTimer]) clearTimeout(timer);
      lab.audio.audioCtx?.close?.();
      document.documentElement.classList.remove('ll-dialog-open');
      clearBindings();
    }
  };
  return controller;
}
