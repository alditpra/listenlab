import { COLOR_PRESETS, LEVELS } from '../presets.js';

export function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

export function formatBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('id-ID',{maximumFractionDigits:2})} MB`;
}

export function getColorPreset(colorId) {
  return COLOR_PRESETS.find((c) => c.id === colorId) || COLOR_PRESETS[0];
}

export function getLevelMeta(levelId) {
  return LEVELS.find((l) => l.id === levelId) || LEVELS[0];
}

export function formatDateTime(value) {
  if (!value) return 'Belum ada';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Belum ada';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatSpeed(speed) {
  return String(Number(speed) || 1).replace('.', ',') + '×';
}

export const ai = (name, size=17) => `<i data-lucide="${name}" aria-hidden="true" style="width:${size}px;height:${size}px;flex-shrink:0"></i>`;
export const adminNumber = n => n.toLocaleString('id-ID');
