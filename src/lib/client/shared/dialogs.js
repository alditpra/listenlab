import { replaceLayers } from './surfaces.js';
import { ai, escapeHtml, formatDateTime, formatSpeed } from './format.js';
import { COLOR_PRESETS, ICON_PRESETS } from '../presets.js';

export function createDialogs(lab) {
  const { bind, state } = lab;
  let modalWasOpen = false;
  let confirmWasOpen = false;
  let modalOpenerCap = null;
  let confirmOpenerCap = null;

  function focusDialog(root, selector) {
    const dlg = root.querySelector(selector);
    if (!dlg) return;
    const auto = dlg.querySelector('[data-autofocus]');
    (auto || dlg).focus({ preventScroll: true });
  }

  function restoreOpener(cap) {
    if (!cap) return false;
    if (cap.el && document.contains(cap.el) && !cap.el.disabled) {
      cap.el.focus({ preventScroll: true });
      return true;
    }
    return lab.ui.restoreFocus(cap);
  }

  function renderConfirmDialog() {
    const d = state.confirmDialog;
    return `
      <div
        data-lab-click="${bind(84, function(event) { lab.ui.closeConfirm() })}"
        class="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      >
        <div
          data-confirm-dialog
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-message"
          tabindex="-1"
          data-lab-click="${bind(85, function(event) { event.stopPropagation() })}"
          class="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 safe-pb"
        >
          <h3 id="confirm-title" class="text-base font-extrabold text-ink mb-1.5">${escapeHtml(d.title)}</h3>
          <p id="confirm-message" class="text-[13px] font-medium leading-relaxed text-slate-600 mb-5">${escapeHtml(d.message)}</p>
          ${d.choices?.length?`<select id="draft-recovery" aria-label="Pilih draf" class="w-full rounded-xl border border-slate-200 p-3 mb-5 text-sm">
            ${d.choices.map((title,i)=>`<option value="${i}">${escapeHtml(title)}</option>`).join('')}
          </select>`:''}
          <div class="flex items-center gap-2">
            <button
              data-lab-click="${bind(86, function(event) { lab.ui.closeConfirm() })}"
              data-autofocus
              class="flex-1 min-h-[48px] px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Batal
            </button>
            <button
              data-lab-click="${bind(87, function(event) { lab.ui.confirmYes() })}"
              class="flex-1 min-h-[48px] px-4 rounded-2xl ${d.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-slate-900 hover:bg-slate-800'} text-white text-xs font-bold cursor-pointer"
            >
              ${escapeHtml(d.confirmLabel)}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function renderModal() {
    const root = document.getElementById('modal-root');
    if (!root) return;

    const cap = lab.ui.captureFocus();
    const scrolls = Array.from(root.querySelectorAll('[data-preserve-scroll]')).map(
      (el) => el.scrollTop
    );
    const wasOpen = modalWasOpen;
    const wasConfirm = confirmWasOpen;

    const nowOpen = lab.ui.isAnyModalOpen();
    const nowConfirm = Boolean(state.confirmDialog);
    const opened = (nowOpen && !wasOpen) || (nowConfirm && !wasConfirm);
    const closed = (!nowOpen && wasOpen) || (!nowConfirm && wasConfirm);
    replaceLayers(root, renderBaseModal() + (nowConfirm ? renderConfirmDialog() : ''),
      opened ? 'open' : closed ? 'close' : null);
    if (state.adminTopicModalOpen) {lab.editor.updateEditorStatus();lab.editorView.syncDraftLabel();}
    lab.ui.refreshIcons();
    root.querySelectorAll('[data-preserve-scroll]').forEach((el, i) => {
      if (scrolls[i]) el.scrollTop = scrolls[i];
    });

    document.documentElement.classList.toggle('ll-dialog-open', !!nowOpen);
    const appShell=document.getElementById('app');
    if(appShell) appShell.inert=!!nowOpen;
    const underlay=root.querySelector('[role="dialog"]');
    if(underlay) underlay.inert=!!state.confirmDialog;
    const storageAlert=document.getElementById('save-warning');
    if(storageAlert) storageAlert.inert=!!nowOpen;
    document.querySelector('#topic-editor [aria-current="step"]')?.scrollIntoView({block:'nearest',inline:'nearest'});

    if (nowConfirm && !wasConfirm) {
      confirmOpenerCap = cap;
      focusDialog(root, '[data-confirm-dialog]');
    } else if (!nowConfirm && wasConfirm) {
      if (!restoreOpener(confirmOpenerCap)) {
        if (nowOpen) focusDialog(root, '[role="dialog"]');
        else {
          const fb = document.querySelector('[data-focus-fallback]');
          if (fb && !fb.disabled) fb.focus({ preventScroll: true });
        }
      }
      confirmOpenerCap = null;
      if (!nowOpen) modalOpenerCap = null;
    } else if (nowOpen && !wasOpen) {
      modalOpenerCap = cap;
      focusDialog(root, '[role="dialog"]');
    } else if (!nowOpen && wasOpen) {
      restoreOpener(modalOpenerCap);
      modalOpenerCap = null;
    } else if (nowOpen) {
      if (!lab.ui.restoreFocus(cap)) focusDialog(root, nowConfirm?'[data-confirm-dialog]':'[role="dialog"]');
    }

    modalWasOpen = nowOpen;
    confirmWasOpen = nowConfirm;
  }

  // Daftar latihan dipakai oleh profil dan pintasan langsung dari menu akun.
  function renderPracticeHistory() {
    return state.history.length
      ? `<div class="divide-y divide-slate-100 border border-slate-200 rounded-2xl px-3.5">
          ${(state.profileHistoryOnly || state.profileHistoryExpanded ? state.history : state.history.slice(0, 8))
            .map(
              (h) => {
                const topic=lab.catalog.getTopic(h.topicId);
                const available=topic && topic.status==='published' && !lab.network.audioUnreadable(topic) && state.view==='home';
                return `
                <div class="lab-history-row">
                  <div class="min-w-0">
                    <p class="text-sm font-bold text-ink">${escapeHtml(h.topicTitle)}</p>
                    <p class="text-xs font-medium text-slate-500 mt-1">${escapeHtml(h.accent || 'English')} · ${formatDateTime(h.completedAt)} · ${formatSpeed(h.speed)}</p>
                  </div>
                  <span class="shrink-0 px-2.5 py-1 rounded-full font-mono text-[11px] font-extrabold ${h.total && h.score >= h.total ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'}">${h.score}/${h.total}</span>
                  ${available?`<div class="lab-history-links">
                    <button type="button" class="lab-text-action" data-lab-click="${bind(126,()=>lab.quiz.openHistoryTopic(topic.id))}"
                      aria-label="Dengarkan lagi · ${escapeHtml(topic.title)}">${ai('headphones',16)} Dengarkan lagi</button>
                    ${h.quizVersion===topic.quizVersion && lab.catalog.progressFor(topic)?.completed && topic.vocab.length?`<button class="lab-text-action" type="button"
                      data-lab-click="${bind('historyVocab',function(event){lab.navigation.openVocabModal(topic.id,event)})}"
                      aria-label="Kosakata dari ${escapeHtml(topic.title)}">${ai('book-open',16)} Kosakata</button>`:''}
                  </div>`:''}
                </div>`;
              }
            )
            .join('')}
        </div>`
      : `<div class="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-8 text-center text-xs font-bold text-slate-500">Belum ada riwayat. Selesaikan satu kuis dulu, nanti hasilnya muncul di sini.</div>`;
  }

  function renderHistoryDialog() {
    return `
      <div data-lab-click="${bind(127, function(event) { lab.session.closeProfile() })}" class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="history-title" tabindex="-1"
             data-lab-click="${bind(128, function(event) { event.stopPropagation() })}"
             class="w-full sm:max-w-lg max-h-[92vh] flex flex-col bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200">
          <div class="flex items-center gap-3 justify-between px-5 sm:px-6 py-4 border-b border-slate-200 shrink-0">
            <div>
              <h3 id="history-title" class="text-base font-extrabold text-ink">Riwayat latihan</h3>
              <p class="text-xs font-medium text-slate-500 mt-1">${state.history.length === 50 ? '50 latihan terakhir' : state.history.length + ' latihan'}</p>
            </div>
            <button type="button" data-lab-click="${bind(129, function(event) { lab.session.closeProfile() })}" aria-label="Tutup riwayat"
                    class="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0">
              <i data-lucide="x" class="w-4 h-4" aria-hidden="true"></i>
            </button>
          </div>
          <div data-preserve-scroll tabindex="0" role="region" aria-label="Daftar latihan"
               class="min-h-0 p-5 sm:p-6 safe-pb overflow-y-auto overscroll-contain">
            <div data-delivery="history" aria-live="polite">${lab.network.renderNotice('history')}</div>
            ${renderPracticeHistory()}
          </div>
        </div>
      </div>`;
  }

  function renderBaseModal() {
    // 0a. Modal Masuk / Daftar
    if (state.authModalOpen) {
      const isRegister = state.authMode === 'register';
      const showMerge = !lab.session.getCurrentUser() && lab.session.guestHasProgress();
      return `
        <div data-lab-click="${bind(130, function(event) { lab.session.closeAuth() })}" class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-title"
            data-lab-click="${bind(131, function(event) { event.stopPropagation() })}"
            data-lab-submit="${bind(132, function(event) { lab.session.submitAuth(event) })}"
            class="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto overscroll-contain"
          >
            <div class="p-5 sm:p-6 safe-pb">
              <div class="flex items-start justify-between gap-3 mb-5">
                <div class="flex-1 min-w-0">
                  <span class="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center mb-3">
                    <i data-lucide="audio-waveform" class="w-5 h-5"></i>
                  </span>
                  <h3 id="auth-title" class="text-lg font-extrabold tracking-tight text-ink">${isRegister ? 'Buat akun ListenLab' : 'Selamat datang kembali'}</h3>
                  <p class="text-xs font-medium leading-relaxed text-slate-600 mt-1">${isRegister ? 'Nilai terbaik dan riwayat latihanmu tersimpan di akun ini.' : 'Masuk lagi untuk melihat nilai dan riwayat latihanmu.'}</p>
                </div>
                <button type="button" data-lab-click="${bind(133, function(event) { lab.session.closeAuth() })}" aria-label="Tutup masuk atau daftar" class="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>

              <div class="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 mb-5" role="group" aria-label="Pilih masuk atau daftar">
                <button type="button" aria-pressed="${!isRegister}" data-lab-click="${bind(134, function(event) { lab.session.setAuthMode('login') })}" class="min-h-[44px] rounded-xl text-xs font-extrabold cursor-pointer ${!isRegister ? 'bg-white text-ink shadow-xs' : 'text-slate-500'}">Masuk</button>
                <button type="button" aria-pressed="${isRegister}" data-lab-click="${bind(135, function(event) { lab.session.setAuthMode('register') })}" class="min-h-[44px] rounded-xl text-xs font-extrabold cursor-pointer ${isRegister ? 'bg-white text-ink shadow-xs' : 'text-slate-500'}">Daftar</button>
              </div>

              <div class="space-y-3">
                ${
                  isRegister
                    ? `<div>
                        <label for="auth-name" class="block text-xs font-bold text-slate-600 mb-1.5">Nama</label>
                        <input id="auth-name" data-autofocus type="text" autocomplete="name" required minlength="2" placeholder="Nama kamu" value="${escapeHtml(state.authDraft.name)}" data-lab-input="${bind(136, function(event) { state.authDraft.name=this.value })}" class="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:border-slate-900" />
                      </div>`
                    : ''
                }
                <div>
                  <label for="auth-email" class="block text-xs font-bold text-slate-600 mb-1.5">Email</label>
                  <input id="auth-email" ${isRegister ? '' : 'data-autofocus'} type="email" autocomplete="email" required placeholder="nama@email.com" value="${escapeHtml(state.authDraft.email)}" data-lab-input="${bind(137, function(event) { state.authDraft.email=this.value })}" class="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:border-slate-900" />
                </div>
                <div>
                  <label for="auth-password" class="block text-xs font-bold text-slate-600 mb-1.5">Kata sandi</label>
                  <input id="auth-password" type="password" autocomplete="${isRegister ? 'new-password' : 'current-password'}" required minlength="10" maxlength="128" aria-describedby="password-help" value="${escapeHtml(state.authDraft.password)}" data-lab-input="${bind(138, function(event) { state.authDraft.password=this.value })}" class="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:border-slate-900" />
                  <p id="password-help" class="mt-1.5 text-xs text-slate-500">${isRegister?'Minimal 10 karakter.':'Keluar dari akun setelah memakai perangkat bersama.'}</p>
                </div>
              </div>

              ${
                showMerge
                  ? `<label class="mt-4 flex items-start gap-3 rounded-2xl border border-blue-200/80 bg-blue-50 px-3.5 py-3 cursor-pointer">
                      <input type="checkbox" aria-label="Simpan nilai latihan tadi ke akun ini" ${state.authDraft.mergeGuest ? 'checked' : ''} data-lab-change="${bind(139, function(event) { state.authDraft.mergeGuest=this.checked })}" class="mt-0.5 w-5 h-5 accent-slate-900 shrink-0" />
                      <span>
                        <span class="block text-xs font-extrabold text-ink">Simpan nilai latihan tadi ke akun ini</span>
                        <span class="block text-[11px] font-medium leading-relaxed text-slate-600 mt-0.5">Nilai dan riwayat latihan tanpa akun tadi akan dipindah ke akun ini setelah kamu ${isRegister ? 'daftar' : 'masuk'}.</span>
                      </span>
                    </label>`
                  : ''
              }

              ${
                state.authError
                  ? `<p class="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-bold text-rose-700" role="alert">${escapeHtml(state.authError)}</p>`
                  : ''
              }

              <button type="submit" class="w-full min-h-[52px] mt-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer">
                <span>${isRegister ? 'Buat akun' : 'Masuk'}</span>
                <i data-lucide="arrow-right" class="w-4 h-4"></i>
              </button>

            </div>
          </form>
        </div>
      `;
    }

    // 0b. Modal Profil & Riwayat latihan
    if (state.profileModalOpen && !state.vocabModalTopicId) {
      const user = lab.session.getCurrentUser();
      if (!user) return '';
      if (state.profileHistoryOnly) return renderHistoryDialog();
      const stats = lab.session.getUserStats(user);
      const publishedCount = lab.catalog.getPublishedTopics().length;
      return `
        <div data-lab-click="${bind(140, function(event) { lab.session.closeProfile() })}" class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-title"
            tabindex="-1"
            data-lab-click="${bind(141, function(event) { event.stopPropagation() })}"
            class="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto overscroll-contain"
          >
            <div class="p-5 sm:p-6 safe-pb">
              <div class="lab-profile-head mb-5">
                  <span aria-hidden="true" class="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center text-base font-extrabold shrink-0">${escapeHtml(user.name.trim().charAt(0).toUpperCase())}</span>
                  <h3 id="profile-title" class="text-base font-extrabold text-ink">${escapeHtml(user.name)}</h3>
                  <p class="text-xs font-medium text-slate-500">${escapeHtml(user.email)} · ${user.role === 'admin' ? 'Pengelola' : 'Pelajar'}</p>
                <div class="flex items-center gap-2 shrink-0">
                  <button data-lab-click="${bind(142, function(event) { lab.session.logout() })}" aria-label="Keluar dari akun" title="Keluar" class="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                    <i data-lucide="log-out" class="w-4 h-4"></i>
                    <span class="hidden sm:inline">Keluar</span>
                  </button>
                  <button data-lab-click="${bind(143, function(event) { lab.session.closeProfile() })}" aria-label="Tutup profil" class="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer">
                    <i data-lucide="x" class="w-4 h-4"></i>
                  </button>
                </div>
              </div>

              <section aria-label="Ringkasan hasil latihan saya" class="grid grid-cols-3 gap-2 mb-5">
                <div class="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-3 text-center">
                  <div class="font-mono text-base font-extrabold text-ink">${stats.passed}/${publishedCount}</div>
                  <div class="text-[11px] font-bold text-slate-500 mt-0.5">Topik Lulus</div>
                </div>
                <div class="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-3 text-center">
                  <div class="font-mono text-base font-extrabold text-ink">${stats.sessions}</div>
                  <div class="text-[11px] font-bold text-slate-500 mt-0.5">Latihan Selesai</div>
                </div>
                <div class="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-3 text-center">
                  <div class="font-mono text-base font-extrabold text-ink">${stats.avgPercent == null ? '—' : `${Math.round(stats.avgPercent)}%`}</div>
                  <div class="text-[11px] font-bold text-slate-500 mt-0.5">Rata-rata Nilai</div>
                </div>
              </section>

              <form data-lab-submit="${bind(144, function(event) { lab.session.saveProfileName(event) })}" class="mb-6">
                <label for="profile-name" class="block text-xs font-bold text-slate-600 mb-1.5">Nama kamu</label>
                <div class="flex gap-2">
                  <input id="profile-name" aria-label="Nama kamu" type="text" autocomplete="name" required minlength="2" value="${escapeHtml(state.profileDraftName)}" data-lab-input="${bind(145, function(event) { state.profileDraftName=this.value })}" class="flex-1 min-w-0 min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:border-slate-900" />
                  <button type="submit" class="min-h-[48px] px-4 rounded-xl bg-slate-900 text-white text-xs font-extrabold shrink-0 cursor-pointer">Simpan</button>
                </div>
                ${state.profileError ? `<p class="text-xs font-bold text-rose-600 mt-2" role="alert">${escapeHtml(state.profileError)}</p>` : ''}
              </form>

              <section aria-labelledby="history-title">
                <div class="flex items-center justify-between gap-3 mb-3">
                  <h4 id="history-title" class="text-sm font-extrabold text-ink">Riwayat latihan</h4>
                  <span class="text-[11px] font-bold text-slate-400">${state.profileHistoryExpanded || state.history.length<=8 ? state.history.length+' latihan terakhir' : '8 dari '+state.history.length+' latihan'}</span>
                </div>
                ${renderPracticeHistory()}
                ${
                  state.history.length > 8
                    ? `<button data-lab-click="${bind(146, function(event) { state.profileHistoryExpanded=!state.profileHistoryExpanded;renderModal(); })}" aria-expanded="${state.profileHistoryExpanded}" class="w-full min-h-[44px] mt-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                        <span>${state.profileHistoryExpanded ? 'Tampilkan lebih sedikit' : `Lihat semua ${state.history.length} latihan`}</span>
                        <i data-lucide="${state.profileHistoryExpanded ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4"></i>
                      </button>`
                    : ''
                }
              </section>
            </div>
          </div>
        </div>
      `;
    }

    // 1. Mobile/Tablet Filter Drawer
    if (state.filterDrawerOpen) {
      const matches=lab.catalog.getFilteredPublishedTopics(lab.home.filterDraft||state).length;
      return `
        <div
          data-lab-click="${bind(147, function(event) { lab.home.closeFilters() })}"
          class="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex justify-end"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Saring topik" data-drawer
            tabindex="-1"
            data-lab-click="${bind(148, function(event) { event.stopPropagation() })}"
            class="w-full max-w-xs bg-canvas h-full shadow-2xl border-l border-slate-200 flex flex-col"
          >
            <div class="px-5 py-4 border-b border-slate-200 bg-white flex items-center justify-between shrink-0">
              <h3 class="text-sm font-extrabold text-ink">Saring topik</h3>
              <button
                data-lab-click="${bind(149, function(event) { lab.home.closeFilters() })}"
                aria-label="Tutup saringan"
                class="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
            <div data-preserve-scroll class="p-5 overflow-y-auto overscroll-contain flex-1">
              ${lab.home.renderFilterGroups()}
            </div>
            ${!matches?`<div role="status" class="lab-match-warning">Tidak ada topik yang cocok. Ubah filter${state.searchQuery.trim()?' atau kata kunci':''}.</div>`:''}
            <div class="p-4 safe-pb border-t border-slate-200 bg-white flex items-center gap-2 shrink-0">
              <button
                data-lab-click="${bind(150, function(event) { lab.home.resetFilterDraft() })}"
                class="min-h-[44px] px-4 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Reset filter
              </button>
              <button
                data-lab-click="${bind(151, function(event) { lab.home.closeFilters(true) })}" aria-live="polite" ${matches?'':'disabled'}
                class="flex-1 min-h-[44px] rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                ${matches ? 'Lihat '+matches+' topik' : '0 hasil'}
              </button>
            </div>
          </div>
        </div>
      `;
    }

    // 2. Vocab Modal ("Kosakata")
    if (state.vocabModalTopicId) {
      const topic = lab.catalog.getTopic(state.vocabModalTopicId);
      if (!topic) {
        return '';
      }
      const acc = lab.catalog.getAccentMeta(topic.accent);
      return `
        <div
          data-lab-click="${bind(152, function(event) { lab.navigation.closeVocabModal() })}"
          class="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Kosakata dari ${escapeHtml(topic.title)}"
            tabindex="-1"
            data-lab-click="${bind(153, function(event) { event.stopPropagation() })}"
            class="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 safe-pb shadow-2xl border border-slate-200 max-h-[85vh] overflow-y-auto overscroll-contain"
          >
            <div class="flex items-start justify-between gap-3 mb-4">
              <div>
                <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold mb-1.5 ${acc.pill}">
                  <span class="w-1.5 h-1.5 rounded-full ${acc.dot}"></span>
                  <span>${escapeHtml(acc.badge)}</span>
                </span>
                <h3 class="text-base font-extrabold text-ink">Kosakata · ${escapeHtml(topic.title)}</h3>
              </div>
              <button data-lab-click="${bind(154, function(event) { lab.navigation.closeVocabModal() })}" aria-label="Tutup kosakata" class="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>

            <div class="space-y-2 mb-5">
              ${topic.vocab
                .map(
                  (v) => `
                <div class="flex items-center justify-between gap-3 bg-canvas border border-slate-200/80 rounded-2xl px-3.5 py-3">
                  <span class="text-sm font-extrabold text-ink" lang="en">${escapeHtml(v.word)}</span>
                  <span class="text-xs font-semibold text-slate-600 text-right">${escapeHtml(v.meaning)}</span>
                </div>`
                )
                .join('')}
            </div>

            <div class="flex items-center gap-2">
              <button data-lab-click="${bind(155, function(event) { lab.navigation.closeVocabModal() })}" class="min-h-[48px] px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer">
                Tutup
              </button>
              <button data-lab-click="${bind(156, function(event) { const historyEntry=state.profileModalOpen;state.profileModalOpen=false;lab.navigation.openTopic(topic.id,false,{historyEntry}) })}" class="flex-1 min-h-[48px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i data-lucide="play" class="w-3.5 h-3.5 fill-current"></i>
                <span>Dengarkan lagi</span>
              </button>
            </div>
          </div>
        </div>
      `;
    }

    if (state.adminTopicModalOpen && state.adminTopicDraft) return lab.editorView.renderTopicEditor();

    // 4. Accent Add/Edit Modal
    if (state.accentModalOpen && state.accentDraft) {
      const d = state.accentDraft;
      return `
        <div data-lab-click="${bind(157, function(event) { lab.metadata.requestCloseAccentModal() })}" class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form role="dialog" aria-modal="true" aria-label="${d.isNew ? 'Tambah aksen Inggris' : 'Ubah aksen Inggris'}" data-lab-click="${bind(158, function(event) { event.stopPropagation() })}" data-lab-submit="${bind(159, function(event) { lab.metadata.saveAccentDraft(event) })}" class="w-full max-w-md bg-white rounded-3xl p-5 sm:p-6 safe-pb shadow-2xl border border-slate-200 space-y-4">
            <div class="flex items-center justify-between">
              <h3 class="text-base font-extrabold text-ink">${d.isNew ? 'Tambah Aksen Inggris' : 'Ubah Aksen Inggris'}</h3>
              <button type="button" data-lab-click="${bind(160, function(event) { lab.metadata.requestCloseAccentModal() })}" aria-label="Tutup formulir aksen" class="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>

            <div class="space-y-3">
              <div>
                <label class="block text-xs font-bold text-slate-600 mb-1">Nama Aksen</label>
                <input
                  data-autofocus
                  type="text"
                  required
                  aria-label="Nama aksen"
                  placeholder="mis. Scottish, Canadian, Singlish"
                  value="${escapeHtml(d.label)}"
                  data-lab-input="${bind(161, function(event) { state.accentDraft.label=this.value })}"
                  class="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 text-sm font-semibold"
                />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 mb-1">Singkatan (2–4 huruf)</label>
                <input
                  type="text"
                  required
                  maxlength="4"
                  aria-label="Singkatan aksen"
                  placeholder="mis. SCO"
                  value="${escapeHtml(d.code)}"
                  data-lab-input="${bind(162, function(event) { state.accentDraft.code=this.value.toUpperCase() })}"
                  class="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono font-bold uppercase"
                />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 mb-2">Warna Tanda</label>
                <div class="grid grid-cols-4 gap-2">
                  ${COLOR_PRESETS.map(
                    (c) => `
                    <button
                      type="button"
                      aria-pressed="${d.colorId === c.id}"
                      aria-label="Warna tanda ${c.label}"
                      data-lab-click="${bind(164, function(event) { state.accentDraft.colorId=c.id;renderModal(); })}"
                      class="min-h-[44px] rounded-xl border flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer ${
                        d.colorId === c.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'
                      }"
                    >
                      <span class="w-3 h-3 rounded-full ${c.dot} ${d.colorId === c.id ? 'ring-2 ring-white' : ''}"></span>
                    </button>`
                  ).join('')}
                </div>
              </div>
            </div>

            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-lab-click="${bind(165, function(event) { lab.metadata.requestCloseAccentModal() })}" class="min-h-[44px] px-4 rounded-xl bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer">Batal</button>
              <button type="submit" class="min-h-[44px] px-5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer">Simpan</button>
            </div>
          </form>
        </div>
      `;
    }

    // 5. Category Add/Edit Modal
    if (state.categoryModalOpen && state.categoryDraft) {
      const d = state.categoryDraft;
      return `
        <div data-lab-click="${bind(166, function(event) { lab.metadata.requestCloseCategoryModal() })}" class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form role="dialog" aria-modal="true" aria-label="${d.isNew ? 'Tambah kategori' : 'Ubah kategori'}" data-lab-click="${bind(167, function(event) { event.stopPropagation() })}" data-lab-submit="${bind(168, function(event) { lab.metadata.saveCategoryDraft(event) })}" class="w-full max-w-md bg-white rounded-3xl p-5 sm:p-6 safe-pb shadow-2xl border border-slate-200 space-y-4">
            <div class="flex items-center justify-between">
              <h3 class="text-base font-extrabold text-ink">${d.isNew ? 'Tambah Kategori' : 'Ubah Kategori'}</h3>
              <button type="button" data-lab-click="${bind(169, function(event) { lab.metadata.requestCloseCategoryModal() })}" aria-label="Tutup formulir kategori" class="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>

            <div class="space-y-3">
              <div>
                <label class="block text-xs font-bold text-slate-600 mb-1">Nama Kategori</label>
                <input
                  data-autofocus
                  type="text"
                  required
                  aria-label="Nama kategori"
                  placeholder="mis. Interview Kerja, IELTS Prep"
                  value="${escapeHtml(d.label)}"
                  data-lab-input="${bind(170, function(event) { state.categoryDraft.label=this.value })}"
                  class="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 text-sm font-semibold"
                />
              </div>
              <div>
                <label class="block text-xs font-bold text-slate-600 mb-2">Pilih Ikon</label>
                <div class="grid grid-cols-5 gap-2">
                  ${ICON_PRESETS.map(
                    (ic) => `
                    <button
                      type="button"
                      aria-pressed="${d.icon === ic.id}"
                      aria-label="Ikon ${ic.label}"
                      data-lab-click="${bind(171, function(event) { state.categoryDraft.icon=ic.id;renderModal(); })}"
                      title="${ic.label}"
                      class="min-h-[44px] rounded-xl border flex items-center justify-center cursor-pointer ${
                        d.icon === ic.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'
                      }"
                    >
                      <i data-lucide="${ic.id}" class="w-4 h-4"></i>
                    </button>`
                  ).join('')}
                </div>
              </div>
            </div>

            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-lab-click="${bind(172, function(event) { lab.metadata.requestCloseCategoryModal() })}" class="min-h-[44px] px-4 rounded-xl bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer">Batal</button>
              <button type="submit" class="min-h-[44px] px-5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer">Simpan</button>
            </div>
          </form>
        </div>
      `;
    }

    return '';
  }

  return {
    renderBaseModal, renderModal
  };
}
