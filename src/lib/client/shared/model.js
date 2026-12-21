export const DEFAULT_ACCENTS = [];
export const DEFAULT_CATEGORIES = [];

export function safeId(value, fallbackPrefix = 'item') {
  const raw = String(value || '').trim();
  if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(raw)) return raw;
  const slug = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `${fallbackPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeTopic(topic, stripBlob = false) {
  const t = topic && typeof topic === 'object' ? topic : {};
  const audioId = typeof t.audioId === 'string' ? t.audioId : '';
  const preview = !stripBlob && typeof t.audioUrl === 'string' && t.audioUrl.startsWith('blob:');
  const audioUrl = audioId ? audioPath(audioId) : preview ? t.audioUrl : '';
  const audioMissing = !audioUrl && !!t.audioMissing;
  const {demoSegments,demoSegmentsText,draftUrl,externalAudioUrl,audioChoice,...fields}=t;
  return {
    ...fields,
    id: safeId(t.id, 'topic'),
    title: t.title || 'Topik tanpa judul',
    accent: safeId(t.accent || (DEFAULT_ACCENTS[0] && DEFAULT_ACCENTS[0].id), 'accent'),
    level: t.level || 'Dasar',
    category: safeId(
      t.category || (DEFAULT_CATEGORIES[0] && DEFAULT_CATEGORIES[0].id),
      'category'
    ),
    status: audioId && t.status === 'published' ? 'published' : 'draft',
    durationSec: audioUrl ? Math.max(0,Number(t.durationSec)||0) : 0,
    audioUrl,
    audioName: audioUrl ? t.audioName || '' : '',
    audioSize: audioUrl ? Number(t.audioSize)||0 : 0,
    audioId, audioMissing, audioPending:!audioUrl && !audioMissing, audioSource:'upload',
    quizVersion: Math.max(1, Number(t.quizVersion) || 1),
    vocab: Array.isArray(t.vocab) ? t.vocab : [],
    quiz: Array.isArray(t.quiz) ? t.quiz.map(({clip,segment,insight,...q})=>q) : [],
    createdAt: Number(t.createdAt) || null,
    updatedAt: Number(t.updatedAt) || null,
  };
}

export function normalizeAccents(accents) {
  const list = Array.isArray(accents) && accents.length ? accents : DEFAULT_ACCENTS;
  return list.map((a) => ({
    ...a,
    id: safeId(a.id || a.label, 'accent'),
  }));
}

export function normalizeCategories(categories) {
  const list =
    Array.isArray(categories) && categories.length ? categories : DEFAULT_CATEGORIES;
  return list.map((c) => ({
    ...c,
    id: safeId(c.id || c.label, 'category'),
    label: c.label || c.id || 'Kategori',
    icon: c.icon || 'globe',
  }));
}

export const audioPath = id => '/api/audio/' + encodeURIComponent(id);

export function quizSignature(quiz) {
  return JSON.stringify(quiz.map(q => [q.type, q.prompt, q.options, q.answer]));
}

export function createEmptyQuizQuestion(type = 'paham_inti') {
  if (type === 'benar_salah') {
    return { type: 'benar_salah', prompt: '', options: ['Benar', 'Salah'], answer: 0 };
  }
  return { type, prompt: '', options: ['', '', ''], answer: 0 };
}

// Revisi belum terbit tetap terpisah dari materi yang dilihat pelajar.
export function recordingTopics(list) {
  return list.flatMap(t=>t.revision?[t,t.revision]:[t]);
}

export function normalizeStoredTopic(raw) {
  const topic=normalizeTopic(raw,true);
  if (topic.revision) {
    const revision=normalizeTopic({...topic.revision,id:topic.id,status:'draft',revision:null},true);
    topic.revision=revision;
  }
  return topic;
}

export function hasVocabulary(t) {
  return t.vocab.some(v=>String(v.word||'').trim() && String(v.meaning||'').trim());
}

export const hasAudio = t => Boolean(t?.audioUrl && (
  (t.audioId && t.audioUrl===audioPath(t.audioId)) ||
  (t.status==='draft' && t.id?.startsWith('preview-') && t.audioUrl.startsWith('blob:'))
));

export function completeQuizCount(t) {
  return t.quiz.filter(q=>q.prompt?.trim() &&
    q.options?.length===(q.type==='benar_salah'?2:3) && q.options.every(o=>o.trim()) &&
    new Set(q.options.map(o=>o.trim().toLowerCase())).size===q.options.length &&
    Number.isInteger(q.answer) && q.answer>=0 && q.answer<q.options.length).length;
}
