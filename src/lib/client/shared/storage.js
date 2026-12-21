export const KEYS = {lastBackupAt:'listenlab.backup',users:'outbox'};
export const SESSION_KEYS = {guestData:'listenlab.guest',guestBannerDismissed:'listenlab.hideBanner'};

export function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

export function writeStorage(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {}
}

export function readSessionStorage(key, fallback) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

export function normalizeProgress(progress) {
  const out = {};
  if (!progress || typeof progress !== 'object' || Array.isArray(progress)) return out;
  Object.entries(progress).forEach(([topicId, rec]) => {
    if (!rec || typeof rec !== 'object') return;
    const total = Math.max(0, Number(rec.total) || 0);
    const score = Math.min(total, Math.max(0, Number(rec.score) || 0));
    out[topicId] = {
      quizVersion: Math.max(1, Number(rec.quizVersion) || 1),
      score,
      total,
      completed: Boolean(rec.completed),
      attempts: Math.max(rec.completed ? 1 : 0, Number(rec.attempts) || 0),
      lastScore: rec.lastScore == null ? score : Math.min(total, Math.max(0, Number(rec.lastScore) || 0)),
      lastPlayedAt: rec.lastPlayedAt || null,
    };
  });
  return out;
}

export function normalizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter((h) => h && typeof h === 'object')
    .map((h) => ({
      id: h.id || `hist-${h.completedAt || Date.now()}-${h.topicId || 'topik'}`,
      topicId: h.topicId || '',
      quizVersion: Math.max(1, Number(h.quizVersion) || 1),
      topicTitle: h.topicTitle || 'Topik latihan',
      accent: h.accent || '',
      score: Math.max(0, Number(h.score) || 0),
      total: Math.max(0, Number(h.total) || 0),
      speed: Number(h.speed) || 1,
      completedAt: h.completedAt || new Date().toISOString(),
    }))
    .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt))
    .slice(0, 50);
}
