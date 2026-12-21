import { KEYS, SESSION_KEYS, normalizeHistory, normalizeProgress, readSessionStorage, readStorage } from './shared/storage.js';

export function createState() {
  const savedGuest = readSessionStorage(SESSION_KEYS.guestData,null);
  const initialGuestData = {
    progress: normalizeProgress(savedGuest?.progress),
    history: normalizeHistory(savedGuest?.history),
    attempts: Array.isArray(savedGuest?.attempts) ? savedGuest.attempts : []
  };
  const state = {
    accents: [], categories: [], topics: [], users: [],
    currentUserId:null, guestData:initialGuestData,
    progress:initialGuestData.progress, history:initialGuestData.history,
    guestBannerDismissed: readSessionStorage(SESSION_KEYS.guestBannerDismissed, false),
    // Autentikasi & profil
    authModalOpen: false,
    authMode: 'login', // 'login' | 'register'
    authDraft: { name: '', email: '', password: '', mergeGuest: true },
    authError: '',
    profileModalOpen: false,
    profileDraftName: '',
    profileError: '',
    profileHistoryOnly: false,
    profileHistoryExpanded: false,
    previewMode: false,
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
    view: 'home', // 'home' | 'player' | 'quiz' | 'result' | 'admin'
    // Home filters & search
    searchQuery: '',
    filterAccent: 'Semua',
    filterLevel: 'Semua',
    filterCategory: 'Semua',
    filterStatus: 'Semua', // 'Semua' | 'belum' | 'berlangsung' | 'belum-lulus' | 'lulus'
    sortOrder: 'disarankan', // 'disarankan' | 'terbaru' | 'judul'
    homeVisibleCount: 18,
    homeFilterSig: '',
    filterDrawerOpen: false,
    openFilterGroup: 'auto',
    // Active topic & playback
    topicId: null,
    isPlaying: false,
    isBuffering: false,
    audioError: '',
    audioEnded: false,
    currentTime: 0,
    duration: 0,
    speedIndex: 1,
    hasListened: false,
    rewindRepeatCount: 0,
    // Quiz
    quizItems: [],
    quizAnswers: [],
    resultEntryId: null,
    savingQuiz: false,
    resultWarning: '',
    quizIndex: 0,
    selectedAnswer: null,
    quizScore: 0,
    quizInProgress: false,
    // Vocab Modal
    vocabModalTopicId: null,
    // Admin State
    adminTab: 'summary', // 'summary' | 'topics' | 'accents' | 'categories' | 'users'
    adminSearch: '',
    adminFilterAccent: 'Semua',
    adminFilterStatus: 'Semua', // 'Semua' | 'published' | 'draft'
    adminFilterLevel: 'Semua',
    adminFilterAudio: 'Semua',
    adminUserSearch: '',
    adminUserRoleFilter: 'Semua', // 'Semua' | 'learner' | 'admin'
    adminSort: 'diubah', // 'diubah' | 'judul' | 'belum-lengkap'
    adminVisibleCount: 20,
    adminTopicsSig: '',
    adminSelectedTopics: [],
    adminQuality:'Semua', adminFiltersOpen:false, adminShowAllActivity:false,
    sampleId:null, editorPage:'info', editorPreview:null, checkEditor:false, adminScroll:0,
    viewer:null, summary:null, directoryTotal:0, directoryNext:null,
    directoryLoading:false, directoryError:'', resultTopic:null, deferredCatalog:null,
    lastBackupAt: readStorage(KEYS.lastBackupAt, null),
    backupFeedback: null,
    adminMenuTopicId: null,
    adminFormErrors: {},
    adminTopicModalOpen: false, editorConflict: false,
    adminTopicDraft: null,
    adminAudioError: '',
    csvImportFeedback: null, // { type: 'success'|'error', message, details: [] }
    csvGuideOpen: false,
    quickUploadTopicId: null,
    // Admin Accent & Category Modal
    accentModalOpen: false,
    accentDraft: null,
    categoryModalOpen: false,
    categoryDraft: null,
    // Dialog konfirmasi (hapus, buang perubahan, timpa CSV)
    confirmDialog: null, // { title, message, confirmLabel, danger, onConfirm }
    // Snapshot draft saat modal dibuka, untuk tahu ada perubahan belum disimpan
    adminTopicSnapshot: '',
    accentSnapshot: '',
    categorySnapshot: '',
  };
  return state;
}
