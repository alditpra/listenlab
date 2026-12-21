import { ai, escapeHtml } from './format.js';

export function createUi(lab) {
  const { attachHandlers, listen, render, state } = lab;
  const THEME_KEY = 'listenlab.theme';

  function applyTheme(theme, persist) {
    state.theme = theme;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0A0F1C' : '#F8FAFC');
    if (persist) {
      try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    }
  }

  function toggleTheme() {
    const next = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
    render();
  }

  // Selama pengguna belum memilih sendiri, ikuti tema sistem secara langsung
  listen(window.matchMedia('(prefers-color-scheme: dark)'), 'change', (e) => {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (err) {}
    if (saved === 'dark' || saved === 'light') return;
    applyTheme(e.matches ? 'dark' : 'light', false);
    if (state.view === 'home' || state.view === 'admin') render();
  });

  function focusKeyOf(el) {
    if (el.id) return '#'+el.id;
    if (el.hasAttribute?.('data-topic-button')) return 'topic-'+el.dataset.topicButton;
    if (el.hasAttribute?.('data-filter-option')) return 'option-'+el.getAttribute('data-lab-click');
    return [
      el.tagName,
      el.getAttribute('data-lab-click') || '',
      el.getAttribute('data-lab-input') || '',
      el.getAttribute('data-lab-change') || '',
      (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60),
    ].join('|');
  }

  function captureFocus() {
    const el = document.activeElement;
    if (!el || el === document.body || !el.closest) return null;
    const inModal = el.closest('#modal-root');
    const inApp = el.closest('#app');
    if (!inModal && !inApp) return null;
    let selStart = null;
    let selEnd = null;
    try {
      if (typeof el.selectionStart === 'number') {
        selStart = el.selectionStart;
        selEnd = el.selectionEnd;
      }
    } catch (e) {}
    return { rootId: inModal ? 'modal-root' : 'app', key: focusKeyOf(el), el, selStart, selEnd };
  }

  function restoreFocus(cap) {
    if (!cap) return false;
    const root = document.getElementById(cap.rootId);
    if (!root) return false;
    const candidates = root.querySelectorAll(
      'button, input, select, textarea, [tabindex]'
    );
    for (const el of candidates) {
      if (focusKeyOf(el) !== cap.key) continue;
      if (el.disabled) {
        // Kontrolnya kini nonaktif (mis. opsi kuis sesudah dijawab):
        // pindahkan fokus ke aksi lanjutan yang ditandai.
        const fb = document.querySelector('[data-focus-fallback]');
        if (fb && !fb.disabled) {
          fb.focus({ preventScroll: true });
          return true;
        }
        return false;
      }
      el.focus({ preventScroll: true });
      if (cap.selStart !== null && typeof el.setSelectionRange === 'function') {
        try { el.setSelectionRange(cap.selStart, cap.selEnd); } catch (e) {}
      }
      return true;
    }
    return false;
  }

  function isAnyModalOpen() {
    return Boolean(
      state.filterDrawerOpen ||
      state.vocabModalTopicId ||
      state.authModalOpen ||
      state.profileModalOpen ||
      state.adminTopicModalOpen ||
      state.accentModalOpen ||
      state.categoryModalOpen ||
      state.confirmDialog
    );
  }

  function askConfirm(opts) {
    state.confirmDialog = {
      title: opts.title,
      message: opts.message,
      choices:opts.choices,
      confirmLabel: opts.confirmLabel || 'Ya, lanjutkan',
      danger: Boolean(opts.danger),
      onConfirm: opts.onConfirm,
    };
    lab.dialogs.renderModal();
  }

  function closeConfirm() {
    state.confirmDialog = null;
    lab.dialogs.renderModal();
  }

  function confirmYes() {
    const dlg = state.confirmDialog;
    state.confirmDialog = null;
    if (!dlg || typeof dlg.onConfirm !== 'function') { lab.dialogs.renderModal(); return; }
    const dialog = document.querySelector('[data-confirm-dialog]');
    if (dialog) dialog.inert = true;
    const selection=Number(document.getElementById('draft-recovery')?.value || 0);
    Promise.resolve(dlg.choices?dlg.onConfirm(selection):dlg.onConfirm()).catch(error => {
      showToast(error.message);
    }).finally(() => {
      if (dialog?.isConnected && !state.confirmDialog) lab.dialogs.renderModal();
    });
  }

  function refreshIcons() {
    attachHandlers();
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
      // Pertahankan ikon yang sudah jadi saat hanya daftar hasil yang berubah.
      document.querySelectorAll('svg[data-lucide]').forEach(el => el.removeAttribute('data-lucide'));
    }
  }

  let toastTimer = null;
  let remaining = 0;
  let deadline = 0;

  function resumeToast() {
    if (document.hidden || !remaining) return;
    deadline = Date.now() + remaining;
    toastTimer = setTimeout(() => {
      remaining = 0;
      toastTimer = null;
      document.getElementById('toast')?.classList.replace('opacity-100', 'opacity-0');
    }, remaining);
  }

  listen(document, 'visibilitychange', () => {
    if (!document.hidden) {
      if (toastTimer === null) resumeToast();
    } else if (toastTimer !== null) {
      clearTimeout(toastTimer);
      toastTimer = null;
      remaining = Math.max(1, deadline - Date.now());
    }
  });

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    const warning=lab.progress.failedSaves.size && /sudah|tersimpan|disimpan|berhasil/i.test(msg);
    const message=warning?'Perubahan belum tersimpan. Periksa penyimpanan browser.':msg;
    const issue=warning || /gagal|hilang|belum bisa|periksa|tidak bisa|belum siap|belum lengkap|kosong/i.test(message);
    el.innerHTML=ai(issue?'circle-alert':'circle-check',17)+'<span>'+escapeHtml(message)+'</span>';
    refreshIcons();
    el.classList.remove('opacity-0');
    el.classList.add('opacity-100');
    clearTimeout(toastTimer);
    toastTimer = null;
    remaining = issue ? 4500 : 2400;
    resumeToast();
  }

  return {
    askConfirm, captureFocus, closeConfirm, confirmYes, focusKeyOf, isAnyModalOpen, refreshIcons,
    restoreFocus, showToast, toggleTheme, get toastTimer() { return toastTimer; }
  };
}
