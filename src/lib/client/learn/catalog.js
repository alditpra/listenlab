import { DEFAULT_ACCENTS, DEFAULT_CATEGORIES, completeQuizCount, hasAudio } from '../shared/model.js';
import { getColorPreset, getLevelMeta } from '../shared/format.js';

export function createCatalog(lab) {
  const { state } = lab;
  function getAccentMeta(accentId) {
    const found = state.accents.find((a) => a.id === accentId) || state.accents[0] || DEFAULT_ACCENTS[0];
    const color = getColorPreset(found.colorId);
    const { label: colorLabel, id: colorPresetId, ...colorTokens } = color;
    return { ...found, ...colorTokens, colorLabel, badge: found.label };
  }

  function getCategoryMeta(catId) {
    return state.categories.find((c) => c.id === catId) || state.categories[0] || DEFAULT_CATEGORIES[0];
  }

  function getTopic(id = state.topicId) {
    if (state.editorPreview && id===state.editorPreview.id) return state.editorPreview;
    return state.topics.find((t) => t.id === id) || null;
  }

  function getPublishedTopics() {
    return state.topics.filter((t) => t.status === 'published' && hasAudio(t));
  }

  function topicSearchText(t, includeVocabulary = !!progressFor(t)?.completed) {
    const acc = getAccentMeta(t.accent);
    const cat = getCategoryMeta(t.category);
    const vocabText = (includeVocabulary ? t.vocab || [] : []).map((v) => `${v.word} ${v.meaning}`).join(' ');
    return `${t.title} ${acc.label} ${acc.badge} ${acc.code || ''} ${cat.label} ${t.level} ${vocabText}`.toLowerCase();
  }

  // Nilai kelulusan tetap ada saat pelajar sedang mengulang kuis.
  function hasPassed(t) {
    const rec = progressFor(t);
    return !!rec?.completed && rec.score >= t.quiz.length;
  }

  function topicProgressState(t) {
    if (lab.quiz.findAttempt(t)) return 'berlangsung';
    if (hasPassed(t)) return 'lulus';
    return progressFor(t)?.completed ? 'dicoba' : 'belum';
  }

  const HOME_PAGE_SIZE = 18;
  const ADMIN_PAGE_SIZE = 20;

  // Dahulukan sesi yang dijeda, lalu percobaan yang belum lulus.
  function sortPublishedTopics(list, mode = state.sortOrder) {
    const orderIndex = new Map(state.topics.map((t, i) => [t.id, i]));
    const byNewest = (a, b) =>
      (b.createdAt || 0) - (a.createdAt || 0) ||
      orderIndex.get(a.id) - orderIndex.get(b.id);
    const sorted = [...list];
    if (mode === 'judul') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'id'));
    } else if (mode === 'terbaru') {
      sorted.sort(byNewest);
    } else {
      const rank = { berlangsung: 0, dicoba: 1, belum: 2, lulus: 3 };
      const priorities = new Map(list.map(t => [t.id, rank[topicProgressState(t)]]));
      sorted.sort(
        (a, b) =>
          priorities.get(a.id) - priorities.get(b.id) ||
          getLevelMeta(a.level).bars - getLevelMeta(b.level).bars ||
          byNewest(a, b)
      );
    }
    return sorted;
  }

  function getFilteredPublishedTopics(chosen = state) {
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = getPublishedTopics().filter((t) => {
      if (chosen.filterAccent !== 'Semua' && t.accent !== chosen.filterAccent) return false;
      if (chosen.filterLevel !== 'Semua' && t.level !== chosen.filterLevel) return false;
      if (chosen.filterCategory !== 'Semua' && t.category !== chosen.filterCategory) return false;
      if (chosen.filterStatus === 'lulus') {
        if (!hasPassed(t)) return false;
      } else if (chosen.filterStatus !== 'Semua') {
        const expected = chosen.filterStatus === 'belum-lulus' ? 'dicoba' : chosen.filterStatus;
        if (topicProgressState(t) !== expected) return false;
      }
      if (q && !topicSearchText(t).includes(q)) return false;
      return true;
    });
    return sortPublishedTopics(filtered);
  }

  // Pilih sesi yang dijeda paling baru, lalu latihan yang belum lulus.
  function getContinueTopic() {
    const pub = getPublishedTopics();
    const byId = new Map(pub.map(t => [t.id, t]));
    for (const entry of lab.quiz.paused) {
      const t = byId.get(entry.topic);
      if (entry.owner === state.currentUserId && t && lab.quiz.findAttempt(t)) return t;
    }
    for (const h of state.history) {
      const t = byId.get(h.topicId);
      if (t && topicProgressState(t) === 'dicoba') return t;
    }
    return sortPublishedTopics(pub.filter(t => !hasPassed(t)), 'disarankan')[0] || null;
  }

  // Penanda kelengkapan untuk pengelola: apa saja yang masih kurang
  // dari satu topik, dalam bahasa sehari-hari.
  function needsContent(t) {
    return !t.audioMissing && !t.audioPending && !lab.network.audioUnreadable(t) && !lab.editor.canPublish(t);
  }

  function topicCompletenessIssues(t) {
    const issues = [];
    if (lab.network.audioUnreadable(t)) issues.push('Penyimpanan rekaman belum bisa dibaca.');
    else if (t.audioMissing) issues.push('Rekaman hilang. Unggah ulang sebelum menerbitkan.');
    else if (!hasAudio(t)) issues.push('Unggah rekaman terlebih dahulu.');
    const count = completeQuizCount(t);
    if (!count || count !== t.quiz.length) issues.push('Kuis belum lengkap.');
    else if (needsContent(t)) issues.push('Periksa judul, rekaman, atau kosakata.');
    return issues;
  }

  function getActiveFilterCount(includeSearch=true) {
    let c = 0;
    if (state.filterAccent !== 'Semua') c++;
    if (state.filterLevel !== 'Semua') c++;
    if (state.filterCategory !== 'Semua') c++;
    if (state.filterStatus !== 'Semua') c++;
    if (includeSearch && state.searchQuery.trim()) c++;
    return c;
  }

  function countTopicsByAccent(accentId) {
    return state.topics.filter((t) => t.accent === accentId || t.revision?.accent === accentId).length;
  }

  function countTopicsByCategory(catId) {
    return state.topics.filter((t) => t.category === catId || t.revision?.category === catId).length;
  }

  function progressFor(topic, progress = state.progress) {
    const rec = progress[topic.id];
    if (!rec || rec.total !== topic.quiz.length ||
        (rec.quizVersion || 1) !== topic.quizVersion) return null;
    return rec;
  }

  const audioNameFor=t=>lab.network.audioUnreadable(t)?'Belum terbaca':
    t.audioMissing?'File hilang':hasAudio(t)?'Rekaman':'Belum ada';

  return {
    ADMIN_PAGE_SIZE, HOME_PAGE_SIZE, audioNameFor, countTopicsByAccent, countTopicsByCategory,
    getAccentMeta, getActiveFilterCount, getCategoryMeta, getContinueTopic,
    getFilteredPublishedTopics, getPublishedTopics, getTopic, hasPassed, needsContent, progressFor, topicCompletenessIssues,
    topicProgressState, topicSearchText
  };
}
