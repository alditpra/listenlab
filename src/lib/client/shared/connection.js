import { ai } from './format.js';
import { KEYS, SESSION_KEYS } from './storage.js';

export function createNetwork(lab) {
  const { bind, call, listen, state } = lab;
  const connection = {
    mode: 'normal', simulatedFailure: false, catalog: 'ready', catalogTimer: null, searchTimer: null,
    syncTimer: null, syncing: false, syncUser: null,
  };

  function disconnected() {
    return connection.mode === 'offline' || navigator.onLine === false;
  }

  function demoLatency() {
    return connection.mode === 'slow' ? 1800 : 360;
  }

  function testConnection() {
    if (state.view !== 'admin' || !lab.session.isAdminUser()) return;
    const dialog = document.getElementById('connection-test');
    if (!dialog) return;
    const selected = dialog.querySelector('input[value="' + connection.mode + '"]');
    if (selected) selected.checked = true;
    const info = dialog.querySelector('#connection-health');
    info.textContent = 'Memeriksa koneksi…';
    dialog.showModal();
    call('/health').then(status => info.textContent = status.accounts ? 'Database dan penyimpanan audio terhubung.' : 'Penyimpanan terhubung. Layanan akun belum dikonfigurasi.')
      .catch(() => info.textContent = 'Layanan belum bisa diakses.');
  }

  function resetSimulation() {
    if (connection.mode === 'normal' && !connection.simulatedFailure) return;
    clearTimeout(connection.catalogTimer);
    clearTimeout(connection.searchTimer);
    connection.mode = 'normal';
    connection.catalog = 'ready';
    connection.simulatedFailure = false;
  }

  function setConnection(mode) {
    if (!lab.session.isAdminUser() || !['normal', 'slow', 'offline', 'fail'].includes(mode)) return;
    document.getElementById('connection-test')?.close();
    connection.simulatedFailure = mode === 'fail';
    connection.mode = mode === 'fail' ? 'normal' : mode;
    if (mode === 'fail' && state.view === 'admin') lab.navigation.toggleAdminMode();
    connectionChanged(mode === 'fail');
  }

  function connectionChanged(fail = false) {
    if (disconnected() && state.isBuffering && usesNetworkAudio(lab.catalog.getTopic())) {
      lab.audio.playbackFailed('Koneksi terputus. Sambungkan kembali lalu tekan Coba lagi.');
    }
    if (state.view === 'home') loadCatalog(fail);
    lab.progress.syncAttempts();
    repaintNotices();
  }

  listen(window, 'online', () => connectionChanged());

  listen(window, 'offline', () => connectionChanged());

  function usesNetworkAudio(topic) {
    return !!topic?.audioUrl && !topic.audioUrl.startsWith('blob:');
  }

  function audioUnreadable(topic) {
    return !!topic?.audioId && !topic.audioUrl && !topic.audioMissing;
  }

  function renderNotice(scope) {
    let media = '';
    if ((scope === 'home' || scope === 'admin') &&
        state.topics.some(t => audioUnreadable(t) || audioUnreadable(t.revision))) {
      media = `<div role="status" class="ll-msg warn">${ai('audio-lines',17)}
        <span>Rekaman belum bisa dibaca. Topik lain tetap tersedia.</span>
        <button type="button" data-lab-click="${bind(1, function(event) { lab.inventory.retryLocalAudio() })}" ${connection.retryingAudio ? 'disabled' : ''}>
          ${connection.retryingAudio ? 'Memeriksa…' : 'Coba lagi'}</button></div>`;
    }
    return media + connectionNotice(scope);
  }

  function connectionNotice(scope) {
    const count = lab.progress.pendingAttempts().length;
    const offline = disconnected();
    const result = scope === 'result';
    const admin = scope === 'admin';
    const failed = lab.progress.failedSaves.has(state.currentUserId ? KEYS.users : SESSION_KEYS.guestData);
    if (result && !count && state.resultEntryId && !state.history.some(h=>h.id===state.resultEntryId)) {
      const guest=state.guestData.history.some(h=>h.id===state.resultEntryId);
      return `<div role="status" class="ll-msg warn">${ai('info',17)}<span>${guest ?
        'Nilai ini tetap di mode tamu dan belum masuk ke profil. Riwayat tamu berlaku selama tab ini terbuka.' :
        'Nilai ini tidak tercatat di riwayat profil aktif.'}</span></div>`;
    }
    if (failed && result) return `<div role="alert" class="ll-msg warn">Nilai belum tersimpan. Gunakan Coba lagi di bawah sebelum menutup tab.</div>`;
    if (!result && !count && !offline && connection.mode !== 'slow') return '';
    let msg, icon, cls, action = '';
    if (offline) {
      icon = 'wifi-off'; cls = 'warn';
      const lead = connection.mode === 'offline' ? 'Simulasi luring.' : 'Perangkat sedang luring.';
      const detail = count ? `${count} hasil latihan menunggu sinkronisasi.${failed ? '' : ' Salinan tersimpan di browser ini.'}` :
        admin ? 'Draf tetap bisa disimpan di browser. Terbitkan setelah tersambung.' :
        'Katalog yang sudah dimuat tetap terbuka. Rekaman memerlukan internet.';
      msg = `<b>${lead}</b> ${detail}`;
      action = connection.mode === 'offline'
        ? `<button type="button" data-lab-click="${bind(2, function(event) { setConnection('normal') })}">Pulihkan</button>`
        : `<button type="button" data-lab-click="${bind(3, function(event) { connectionChanged() })}">Coba lagi</button>`;
    } else if (count) {
      const busy = connection.syncing && connection.syncUser === state.currentUserId;
      icon = busy ? 'refresh-cw' : 'clock'; cls = busy ? 'info' : 'warn';
      msg = busy ? `Menyinkronkan ${count} hasil latihan…` : `${count} hasil latihan menunggu sinkronisasi.`;
      if (!busy) action = `<button type="button" data-lab-click="${bind(4, function(event) { lab.progress.syncAttempts() })}">Coba lagi</button>`;
    } else if (result) {
      icon = 'circle-check'; cls = 'ok';
      msg = state.currentUserId ? 'Nilai tersimpan di profilmu.' : 'Nilai tamu tersimpan selama tab ini terbuka.';
    } else {
      icon = 'timer'; cls = 'info';
      msg = 'Simulasi koneksi lambat aktif.';
      action = `<button type="button" data-lab-click="${bind(5, function(event) { setConnection('normal') })}">Akhiri</button>`;
    }
    return `<div role="status" class="ll-msg ${cls}">${ai(icon,17)}<span>${msg}</span>${action}</div>`;
  }

  function repaintNotices() {
    document.querySelectorAll('[data-delivery]').forEach(el => {
      el.innerHTML = renderNotice(el.dataset.delivery);
    });
    lab.ui.refreshIcons();
  }

  function catalogPlaceholder() {
    if (connection.catalog === 'error') {
      return `<div class="bg-white rounded-2xl border border-slate-200 text-center p-6 sm:py-10">
        <div role="alert">
          <span class="inline-flex p-3 rounded-2xl bg-amber-50 text-amber-700">${ai('cloud-off',22)}</span>
          <h2 class="text-base font-extrabold mt-3">Katalog belum bisa dimuat</h2>
          <p class="text-sm text-slate-600 my-2">Pencarian dan filtermu tetap tersimpan. Coba muat ulang daftar topik.</p>
        </div>
        <button type="button" class="mt-3 min-h-[44px] rounded-xl bg-slate-900 text-white px-4 text-sm font-bold" data-lab-click="${bind(6, function(event) { loadCatalog() })}">Coba lagi</button>
      </div>`;
    }
    return `<div role="status" class="text-xs text-slate-500 font-semibold mb-4 flex items-center gap-2">
      ${ai('loader-circle',16)} Memuat topik…</div>
      <div aria-hidden="true" class="lab-list">
        ${Array.from({length:5},()=>`<div class="ll-loading-card px-5 py-4">
          <div class="h-4 rounded bg-slate-100 w-1/2"></div>
          <div class="h-3 rounded bg-slate-100 mt-2 w-1/3"></div>
        </div>`).join('')}
      </div>`;
  }

  function paintCatalog() {
    const results = document.getElementById('catalog-results');
    if (!results || state.view !== 'home') return;
    results.setAttribute('aria-busy', String(connection.catalog === 'loading'));
    results.innerHTML = lab.home.renderCatalog();
    lab.ui.refreshIcons();
  }

  function loadCatalog(fail = false) {
    connection.simulatedFailure = fail;
    clearTimeout(connection.searchTimer);
    clearTimeout(connection.catalogTimer);
    connection.catalog = disconnected() && !fail ? 'ready' : 'loading';
    paintCatalog();
    if (connection.catalog === 'ready') return;
    connection.catalogTimer = setTimeout(() => {
      connection.catalog = fail ? 'error' : 'ready';
      paintCatalog();
    }, demoLatency());
  }

  function searchCatalog() {
    clearTimeout(connection.catalogTimer);
    clearTimeout(connection.searchTimer);
    connection.catalog = 'ready';
    if (disconnected() || !state.searchQuery.trim()) { paintCatalog(); return; }
    // Tunggu jeda mengetik lalu gunakan kata kunci terbaru.
    connection.searchTimer = setTimeout(() => {
      if (state.view !== 'home') return;
      if (connection.mode === 'slow') loadCatalog();
      else paintCatalog();
    }, 180);
  }

  return {
    audioUnreadable, catalogPlaceholder, connection, demoLatency, disconnected, loadCatalog,
    paintCatalog, renderNotice, repaintNotices, resetSimulation, searchCatalog, setConnection, testConnection,
    usesNetworkAudio
  };
}
