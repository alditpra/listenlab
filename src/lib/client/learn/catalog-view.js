import { ai, escapeHtml, formatTime, getColorPreset, getLevelMeta } from '../shared/format.js';
import { LEVELS } from '../presets.js';

const statusLabels = {
  Semua: 'Semua topik', berlangsung: 'Sedang dikerjakan', belum: 'Belum dicoba',
  'belum-lulus': 'Perlu diulang', lulus: 'Sudah lulus'
};

export function createHome(lab) {
  const { bind, listen, render, state } = lab;
  const catalogWide = window.matchMedia('(min-width: 1024px)');

  function topicSearchHint() {
    return catalogWide.matches ? 'Cari topik, aksen, atau kategori…' : 'Cari topik…';
  }

  // Satu input dan satu datalist, termasuk saat ukuran jendela berubah.
  function moveCatalogSearch() {
    const search = document.getElementById('catalog-search');
    if (!search) return;
    const slot = document.getElementById(catalogWide.matches ? 'desktop-search' : 'mobile-search');
    document.getElementById('topic-search').placeholder = topicSearchHint();
    const focused = search.contains(document.activeElement) ? document.activeElement : null;
    if (search.parentElement !== slot) {
      slot.append(search);
      focused?.focus({ preventScroll: true });
    }
    if (catalogWide.matches && state.filterDrawerOpen) {
      closeFilters();
      document.getElementById('topic-search')?.focus({ preventScroll: true });
    }
  }

  listen(catalogWide, 'change', moveCatalogSearch);

  function renderTopicSearch() {
    const suggestions = [
      ...new Set([
        ...lab.catalog.getPublishedTopics().flatMap(t => lab.catalog.progressFor(t)?.completed
          ? [t.title, ...t.vocab.map(v => v.word)] : [t.title]),
        ...state.accents.map((a) => a.label),
        ...state.categories.map((c) => c.label),
      ]),
    ].slice(0, 400);
    return `
      <div id="catalog-search" role="search" aria-label="Pencarian topik" class="relative w-full">
        <i data-lucide="search" aria-hidden="true" class="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
        <input id="topic-search" type="text" inputmode="search" enterkeyhint="search"
               aria-label="Cari topik, aksen, kategori, atau kosakata yang sudah dipelajari" placeholder="${topicSearchHint()}"
               value="${escapeHtml(state.searchQuery)}" list="search-suggestions" data-lab-input="${bind(9, function(event) { updateSearch(this.value, true) })}"
               class="w-full min-h-[48px] lg:min-h-[44px] pl-10 pr-11 rounded-2xl lg:rounded-xl bg-white border border-slate-200 hover:border-slate-300 focus:border-slate-900 focus:outline-none text-sm font-medium text-ink placeholder:text-slate-400 transition" />
        <datalist id="search-suggestions">
          ${suggestions.map((word) => `<option value="${escapeHtml(word)}"></option>`).join('')}
        </datalist>
        <button type="button" id="clear-search" ${state.searchQuery ? '' : 'hidden'}
                data-lab-click="${bind(10, function(event) { updateSearch('');document.getElementById('topic-search').focus({preventScroll:true}) })}"
                aria-label="Hapus pencarian"
                class="w-11 h-11 absolute right-0 top-1/2 -translate-y-1/2 flex items-center justify-center text-slate-500 hover:text-ink rounded-xl">
          <i data-lucide="x" class="w-4 h-4" aria-hidden="true"></i>
        </button>
      </div>`;
  }

  function setAccountMenu(open, focus = '') {
    const trigger = document.getElementById('account-toggle');
    const menu = document.getElementById('account-menu');
    if (!trigger || !menu) return;
    menu.inert = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      const items = menu.querySelectorAll('[role="menuitem"]');
      items[focus === 'last' ? items.length - 1 : 0]?.focus();
    } else if (focus === 'trigger') {
      trigger.focus({ preventScroll: true });
    }
  }

  function accountMenuKeys(event) {
    const menu = document.getElementById('account-menu');
    if (!menu || event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key;
    if (key === 'Tab' && !menu.inert) {
      setAccountMenu(false, 'trigger');
      return;
    }
    if (key === 'Escape' && !menu.inert) {
      event.preventDefault();
      event.stopPropagation();
      setAccountMenu(false, 'trigger');
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    if (menu.inert && (key === 'Home' || key === 'End')) return;
    event.preventDefault();
    if (menu.inert) {
      setAccountMenu(true, key === 'ArrowUp' ? 'last' : 'first');
      return;
    }
    const items = [...menu.querySelectorAll('[role="menuitem"]')];
    const current = items.indexOf(document.activeElement);
    const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1
      : (current + (key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }

  function dismissAccountMenu(event) {
    const menu = document.getElementById('account-menu');
    if (menu && !menu.inert && !menu.parentElement.contains(event.target)) setAccountMenu(false);
  }

  listen(window, 'pointerdown', dismissAccountMenu);

  listen(window, 'focusin', dismissAccountMenu);

  function renderAccountMenu(user) {
    const admin = lab.session.isAdminUser(user);
    const initial = Array.from(user.name.trim())[0]?.toUpperCase() || '?';
    return `
      <div class="relative shrink-0" data-lab-keydown="${bind(11, function(event) { accountMenuKeys(event) })}">
        <button type="button" id="account-toggle" aria-label="Menu akun ${escapeHtml(user.name)}"
                aria-haspopup="menu" aria-controls="account-menu" aria-expanded="false"
                data-lab-click="${bind(12, function(event) { setAccountMenu(this.getAttribute('aria-expanded') !== 'true') })}"
                class="h-11 min-w-[44px] px-1.5 inline-flex items-center justify-center gap-1.5 rounded-full hover:bg-slate-100 transition">
          <span class="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center text-sm font-extrabold" aria-hidden="true">${escapeHtml(initial)}</span>
          <i data-lucide="chevron-down" class="account-chevron w-4 h-4 text-slate-500" aria-hidden="true"></i>
        </button>
        <div id="account-menu" role="menu" aria-label="Menu akun" inert
             class="bg-white border border-slate-200 rounded-2xl p-1.5 text-slate-700">
          <div role="presentation" class="px-3 pt-2.5 pb-3 border-b border-slate-200 mb-1">
            <p class="text-sm font-extrabold text-ink truncate" title="${escapeHtml(user.name)}">${escapeHtml(user.name)}</p>
            <p class="mt-0.5 text-xs text-slate-500 font-medium">${admin ? 'Pengelola' : 'Pelajar'}</p>
          </div>
          <button type="button" role="menuitem" tabindex="-1" class="hover:bg-slate-100 transition"
                  data-lab-click="${bind(13, function(event) { setAccountMenu(false,'trigger');lab.session.openProfile() })}">
            <i data-lucide="user-round" aria-hidden="true" class="w-4 h-4"></i>Profil saya
          </button>
          <button type="button" role="menuitem" tabindex="-1" class="hover:bg-slate-100 transition"
                  data-lab-click="${bind(14, function(event) { setAccountMenu(false,'trigger');lab.session.openProfile('history') })}">
            <i data-lucide="history" aria-hidden="true" class="w-4 h-4"></i>Riwayat latihan
          </button>
          ${admin ? `
            <button type="button" role="menuitem" tabindex="-1" class="hover:bg-slate-100 transition"
                    data-lab-click="${bind(15, function(event) { setAccountMenu(false);lab.navigation.toggleAdminMode();window.scrollTo(0,0) })}">
              <i data-lucide="layout-dashboard" aria-hidden="true" class="w-4 h-4"></i>Ruang pengelola
            </button>` : ''}
          <div role="separator" class="my-1 border-t border-slate-200"></div>
          <button type="button" role="menuitem" tabindex="-1" class="text-rose-700 hover:bg-rose-50 transition"
                  data-lab-click="${bind(16, function(event) { setAccountMenu(false);lab.session.logout() })}">
            <i data-lucide="log-out" aria-hidden="true" class="w-4 h-4"></i>Keluar
          </button>
        </div>
      </div>`;
  }

  function renderTopHeader(search = '') {
    const pub = lab.catalog.getPublishedTopics();
    const passed = pub.filter(lab.catalog.hasPassed).length;
    const user = lab.session.getCurrentUser();
    const themeLabel = state.theme === 'dark' ? 'Ganti ke tampilan terang' : 'Ganti ke tampilan gelap';
    return `
      <header id="catalog-topbar" class="sticky top-0 z-30 h-[62px] shrink-0 bg-canvas/95 backdrop-blur-md border-b border-slate-200/80">
        <div class="catalog-nav max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-full">
          <button type="button" data-lab-click="${bind(17, function(event) { lab.navigation.goHome();window.scrollTo(0,0) })}" aria-label="ListenLab, kembali ke atas"
                  class="justify-self-start min-h-[44px] flex items-center gap-2.5 group text-left min-w-0 rounded-xl">
            <span class="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center transition shrink-0">
              <i data-lucide="audio-waveform" class="w-5 h-5" aria-hidden="true"></i>
            </span>
            <span class="truncate text-[17px] font-extrabold tracking-tight text-ink">ListenLab</span>
          </button>

          <div id="desktop-search">${search}</div>

          <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
            ${pub.length && pub.some(t=>lab.catalog.topicProgressState(t)!=="belum") ? `
              <div role="progressbar" aria-label="Progres latihan" aria-valuemin="0" aria-valuemax="${pub.length}"
                   aria-valuenow="${passed}" aria-valuetext="${passed} dari ${pub.length} topik lulus"
                   class="hidden lg:block min-w-[94px] mr-3">
                <span class="flex items-baseline justify-between gap-2 text-xs font-semibold text-slate-500">
                  <span class="font-mono text-ink font-bold">${passed}/${pub.length}</span>Lulus
                </span>
                <span class="block mt-1.5 h-1 rounded-full bg-slate-200">
                  <span class="block h-full bg-emerald-500 rounded-full" style="width:${100 * passed / pub.length}%"></span>
                </span>
              </div>` : ''}
            <button type="button" data-lab-click="${bind(18, function(event) { lab.ui.toggleTheme() })}" title="${themeLabel}" aria-label="${themeLabel}"
                    class="w-11 h-11 rounded-full hover:bg-slate-200/60 text-slate-700 inline-flex items-center justify-center transition">
              <i data-lucide="${state.theme === 'dark' ? 'sun' : 'moon'}" class="w-[18px] h-[18px]" aria-hidden="true"></i>
            </button>
            ${user ? renderAccountMenu(user) : `
              <button type="button" data-lab-click="${bind(19, function(event) { lab.session.openAuth('login') })}"
                      class="min-h-[44px] px-4 sm:px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[13px] font-bold transition">
                Masuk
              </button>`}
          </div>
        </div>
      </header>
    `;
  }

  function syncFilterRail() {
    const rail = document.getElementById('topic-filters');
    if (!rail) return;
    const height = rail.getBoundingClientRect().height;
    const top = parseFloat(getComputedStyle(rail).getPropertyValue('--filter-top'));
    rail.toggleAttribute('data-sticky', height > 0 && top + height + 16 <= document.documentElement.clientHeight);
  }

  const filterRailObserver = window.ResizeObserver ? new ResizeObserver(syncFilterRail) : null;

  listen(window, 'resize', syncFilterRail);

  function toggleFilterGroup(button) {
    const rail = button.closest('#topic-filters');
    const key = button.dataset.filterGroup;
    state.openFilterGroup = button.getAttribute('aria-expanded') === 'true' ? null : key;
    for (const toggle of rail.querySelectorAll('[data-filter-group]')) {
      const open = toggle.dataset.filterGroup === state.openFilterGroup;
      toggle.setAttribute('aria-expanded', String(open));
      document.getElementById(toggle.getAttribute('aria-controls')).hidden = !open;
    }
    syncFilterRail();
    // Saat sticky dilepas di tengah halaman, jangan sampai judul dan opsi menghilang.
    const rect = button.getBoundingClientRect();
    const firstRow = state.openFilterGroup ? 44 : 0;
    if (rect.top < document.querySelector('#app > header').getBoundingClientRect().bottom ||
        rect.bottom + firstRow > document.documentElement.clientHeight) {
      button.scrollIntoView({ block: 'start' });
    }
  }

  let filterDraft=null;

  function openFilters() {
    // Some touch browsers do not focus a tapped button before opening the dialog.
    document.getElementById('open-filters')?.focus?.({preventScroll:true});
    filterDraft={
      filterStatus:state.filterStatus, filterAccent:state.filterAccent,
      filterCategory:state.filterCategory, filterLevel:state.filterLevel,
    };
    state.filterDrawerOpen=true;
    lab.dialogs.renderModal();
  }

  function closeFilters(apply=false) {
    if (apply && filterDraft) Object.assign(state,filterDraft);
    filterDraft=null;
    state.filterDrawerOpen=false;
    if (apply) refreshFilteredList();
    else lab.dialogs.renderModal();
  }

  function resetFilterDraft() {
    filterDraft={filterStatus:'Semua',filterAccent:'Semua',filterLevel:'Semua',filterCategory:'Semua'};
    lab.dialogs.renderModal();
  }

  function chooseFilter(key,value) {
    if (state.filterDrawerOpen && filterDraft) {
      filterDraft[key]=value;
      lab.dialogs.renderModal();
    } else {
      state[key]=value;
      refreshFilteredList();
    }
  }

  function refreshFilteredList() {
    clearTimeout(lab.network.connection.searchTimer);
    clearTimeout(lab.network.connection.catalogTimer);
    lab.network.connection.catalog='ready';
    render();
    const list=document.getElementById('catalog-results');
    if (list && list.getBoundingClientRect().top<64) list.scrollIntoView({block:'start'});
    if (lab.network.connection.mode==='slow' && !lab.network.disconnected()) lab.network.loadCatalog();
  }

  function topicMeta(t) {
    return [getLevelMeta(t.level).label,lab.catalog.getAccentMeta(t.accent).badge].join(' · ');
  }

  function timeLabel(topic) {
    return formatTime(topic.durationSec);
  }

  function renderSpotlight(t) {
    const attempt=lab.quiz.findAttempt(t);
    const stats=lab.catalog.progressFor(t);
    const text=attempt?'Lanjut kuis':stats?.completed?'Ulangi latihan':'Mulai latihan';
    const hint=attempt ? `${lab.catalog.hasPassed(t)?'Lulus · ':''}Soal ${attempt.position+1} dari ${t.quiz.length} · ${lab.quiz.pauseSaved?'tersimpan di tab ini':'hingga halaman dimuat ulang'}`
      : stats?.completed ? `Terakhir ${stats.lastScore ?? stats.score}/${t.quiz.length} benar`
      : `${t.quiz.length} soal`;
    return `<button type="button" class="lab-feature" data-topic-id="${t.id}" data-topic-button="${t.id}"
        data-lab-click="${bind(20, function() { lab.navigation.openTopic(t.id,false,{directly:!!attempt,trigger:this}) })}">
      <span class="lab-feature-copy">
        <b>${escapeHtml(t.title)}</b>
        <span>${escapeHtml(topicMeta(t))} · ${timeLabel(t)}${!attempt && !stats?.completed?' · '+hint:''}</span>
        ${attempt || stats?.completed ? `<span>${hint}</span>`:''}
      </span>
      <span class="lab-start">${text}${ai('arrow-right',16)}</span>
    </button>`;
  }

  function renderTopicCard(topic) {
    const title=escapeHtml(topic.title);
    const category=lab.catalog.getCategoryMeta(topic.category);
    const attempt=lab.quiz.findAttempt(topic);
    const rec=lab.catalog.progressFor(topic);
    const tried=!!rec?.completed;
    const passed=lab.catalog.hasPassed(topic);
    const total=topic.quiz.length;
    const info=attempt ? `${passed?'Lulus · ':''}Lanjut soal ${attempt.position+1}/${total}` :
      passed?'Lulus':tried?`Ulangi · Terbaik ${rec.score}/${total}`:'';
    const action=attempt?'Lanjut kuis':tried?'Ulangi latihan':'Buka latihan';
    return `<article class="topic-card lab-topic" data-topic-id="${topic.id}">
      <span class="lab-subject" title="${escapeHtml(category.label)}">${ai(escapeHtml(category.icon),19)}</span>
      <div class="lab-row-copy">
        <h2><button type="button" class="topic-card-link" data-topic-button="${topic.id}"
          data-lab-click="${bind(21, function(){lab.navigation.openTopic(topic.id,false,{directly:!!attempt,trigger:this})})}"
          aria-describedby="meta-${topic.id}">${title}<span class="sr-only"> · ${action}</span></button></h2>
        <p class="lab-meta" id="meta-${topic.id}">${escapeHtml(topicMeta(topic))}${info ? `<span class="lab-outcome ${passed&&!attempt?'text-emerald-700':'text-blue-700'}"> · ${info}</span>`:''}
          <span class="sr-only">${timeLabel(topic)}</span>
        </p>
      </div>
      ${tried && topic.vocab.length?`<button type="button" class="lab-vocab" data-lab-click="${bind(22, function(event){lab.navigation.openVocabModal(topic.id,event)})}"
        aria-label="Kosakata dari ${title}">Kosakata</button>`:''}
      <span class="lab-row-time" aria-hidden="true">${timeLabel(topic)} ${ai('chevron-right',16)}</span>
    </article>`;
  }

  function renderFilterGroups(accordion = false) {
    const chosen=accordion ? state : filterDraft || state;
    // "Semua" adalah keadaan bawaan, jadi tampil netral; pilihan spesifik
    // yang aktif tampil pekat agar jelas filter sedang menyaring.
    const semuaCls = (active) =>
      active
        ? 'bg-slate-100 text-ink ring-1 ring-inset ring-slate-300'
        : 'bg-transparent text-slate-600 hover:bg-slate-200/60';
    const pilihCls = (active) =>
      active
        ? 'bg-slate-900 text-white'
        : 'bg-transparent text-slate-600 hover:bg-slate-200/60';
    const check = (active) =>
      active ? '<i data-lucide="check" class="w-3.5 h-3.5 shrink-0"></i>' : '';
    const pub = lab.catalog.getPublishedTopics();
    const passedOf = (list) => list.filter(lab.catalog.hasPassed).length;
    const countCls = (active) =>
      `font-mono text-[11px] shrink-0 ${active ? 'opacity-70' : 'text-slate-500'}`;

    const counts = { Semua: pub.length, berlangsung: 0, belum: 0, 'belum-lulus': 0, lulus: 0 };
    for (const topic of pub) {
      const status = lab.catalog.topicProgressState(topic);
      counts[status === 'dicoba' ? 'belum-lulus' : status]++;
    }
    // Pencapaian tetap bisa dicari meskipun pelajar menjeda percobaan ulang.
    counts.lulus = passedOf(pub);
    const experienced = counts.belum < pub.length || chosen.filterStatus !== 'Semua';
    const tally = list => experienced ? `${passedOf(list)}/${list.length} lulus` : `${list.length}`;
    const statusOptions = Object.entries(statusLabels).map(([id,label]) => [id,label,counts[id]]);

    // Panel ponsel tetap menampilkan daftar lengkap dalam satu area gulir.
    const group = (key, heading, allLabel, choice, buttons) => {
      if (!accordion) {
        return `
          <div>
            <p class="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-2.5 px-1">${heading}</p>
            <div class="space-y-1.5">${buttons}</div>
          </div>`;
      }
      const preferred = experienced ? 'status' : 'level';
      const open = (state.openFilterGroup === 'auto' ? preferred : state.openFilterGroup) === key;
      const summary = escapeHtml(choice || allLabel);
      return `
        <section class="border-t border-slate-200/80">
          <h3>
            <button type="button" class="filter-toggle w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl text-left hover:bg-slate-100 transition"
                    data-filter-group="${key}" aria-expanded="${open}" aria-controls="filter-panel-${key}"
                    data-lab-click="${bind(23, function(event) { toggleFilterGroup(this) })}">
              <span class="min-w-0">
                <span class="block text-[13px] leading-[18px] font-bold text-ink">${heading}</span>
                <span class="filter-summary flex items-center gap-1 mt-0.5 text-xs ${choice ? 'text-blue-700 font-semibold' : 'text-slate-500 font-medium'}">
                  ${choice ? '<i data-lucide="check" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"></i>' : ''}
                  <span class="truncate" title="${summary}">${summary}</span>
                </span>
              </span>
              <i data-lucide="chevron-down" class="filter-chevron w-4 h-4 text-slate-500 shrink-0" aria-hidden="true"></i>
            </button>
          </h3>
          <div id="filter-panel-${key}" class="pb-2" ${open ? '' : 'hidden'}>${buttons}</div>
        </section>`;
    };

    const statusButtons = statusOptions
      .map(([value, label, cnt]) => {
        const active = chosen.filterStatus === value;
        const cls = value === 'Semua' ? semuaCls(active) : pilihCls(active);
        return `
          <button
            data-filter-option data-lab-click="${bind(24, function(event) { chooseFilter('filterStatus',value) })}"
            aria-pressed="${active}"
            class="w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold transition cursor-pointer ${cls}"
          >
            <span class="inline-flex items-center gap-2 min-w-0">${check(active)}<span class="truncate">${label}</span></span>
            <span class="${countCls(active && value !== 'Semua')}">${cnt}</span>
          </button>
        `;
      })
      .join('');

    const accentButtons = `
      <button
        data-filter-option data-lab-click="${bind(25, function(event) { chooseFilter('filterAccent','Semua') })}"
        aria-pressed="${chosen.filterAccent === 'Semua'}"
        class="w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold transition cursor-pointer ${semuaCls(chosen.filterAccent === 'Semua')}"
      >
        <span class="inline-flex items-center gap-2">${check(chosen.filterAccent === 'Semua')}<span>Semua Aksen</span></span>
        <span class="${countCls(false)}">${tally(pub)}</span>
      </button>

      ${state.accents
        .map((a) => {
          const color = getColorPreset(a.colorId);
          const active = chosen.filterAccent === a.id;
          const list = pub.filter((t) => t.accent === a.id);
          const cnt = list.length;
          const passed = passedOf(list);
          const pct = cnt ? Math.round((passed / cnt) * 100) : 0;
          return `
            <button
              data-filter-option data-lab-click="${bind(26, function(event) { chooseFilter('filterAccent',a.id) })}"
              aria-pressed="${active}"
              
              class="w-full min-h-[52px] px-3.5 py-2 rounded-xl flex flex-col justify-center gap-1.5 text-xs font-bold transition cursor-pointer ${pilihCls(active)}"
            >
              <span class="w-full flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-2.5 min-w-0">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0 ${color.dot}"></span>
                  <span class="truncate">${escapeHtml(a.label)}</span>
                </span>
                <span class="${countCls(active)}">${tally(list)}</span>
              </span>
              <span class="w-full h-1 rounded-full overflow-hidden bg-slate-200" aria-hidden="true" ${experienced?"":"hidden"}>
                <span class="block h-full rounded-full bg-emerald-500" style="width:${pct}%"></span>
              </span>
            </button>
          `;
        })
        .join('')}
    `;

    const levelButtons = `
      <button
        data-filter-option data-lab-click="${bind(27, function(event) { chooseFilter('filterLevel','Semua') })}"
        aria-pressed="${chosen.filterLevel === 'Semua'}"
        class="w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold transition cursor-pointer ${semuaCls(chosen.filterLevel === 'Semua')}"
      >
        <span class="inline-flex items-center gap-2">${check(chosen.filterLevel === 'Semua')}<span>Semua Tingkat</span></span>
        <span class="${countCls(false)}">${pub.length}</span>
      </button>

      ${LEVELS.map((l) => {
        const active = chosen.filterLevel === l.id;
        const list = pub.filter((t) => t.level === l.id);
        return `
          <button
            data-filter-option data-lab-click="${bind(28, function(event) { chooseFilter('filterLevel',l.id) })}"
            aria-pressed="${active}"
            
            class="w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold transition cursor-pointer ${pilihCls(active)}"
          >
            <span class="inline-flex items-center gap-2.5">
              <span>${l.label}</span>
            </span>
            <span class="${countCls(active)}">${tally(list)}</span>
          </button>
        `;
      }).join('')}
    `;

    const categoryButtons = `
      <button
        data-filter-option data-lab-click="${bind(29, function(event) { chooseFilter('filterCategory','Semua') })}"
        aria-pressed="${chosen.filterCategory === 'Semua'}"
        class="w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold transition cursor-pointer ${semuaCls(chosen.filterCategory === 'Semua')}"
      >
        <span class="inline-flex items-center gap-2">${check(chosen.filterCategory === 'Semua')}<span>Semua Kategori</span></span>
        <span class="${countCls(false)}">${pub.length}</span>
      </button>

      ${state.categories
        .map((c) => {
          const active = chosen.filterCategory === c.id;
          const cnt = pub.filter((t) => t.category === c.id).length;
          return `
            <button
              data-filter-option data-lab-click="${bind(30, function(event) { chooseFilter('filterCategory',c.id) })}"
              aria-pressed="${active}"
              class="w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold transition cursor-pointer ${pilihCls(active)}"
            >
              <span class="inline-flex items-center gap-2.5 min-w-0">
                <i data-lucide="${escapeHtml(c.icon)}" class="w-4 h-4 shrink-0"></i>
                <span class="truncate">${escapeHtml(c.label)}</span>
              </span>
              <span class="${countCls(active)}">${cnt}</span>
            </button>
          `;
        })
        .join('')}
    `;

    const status=statusOptions.find(([id])=>id===chosen.filterStatus);
    const progress=group('status','Kemajuan saya',statusOptions[0][1],
      chosen.filterStatus !== 'Semua' && status?.[1],statusButtons);
    return `<div class="${accordion?'':'space-y-5'}">
      ${experienced?progress:''}
      ${group('level','Tingkat','Semua tingkat',chosen.filterLevel !== 'Semua' && getLevelMeta(chosen.filterLevel).label,levelButtons)}
      ${group('accent','Aksen','Semua aksen',chosen.filterAccent !== 'Semua' && lab.catalog.getAccentMeta(chosen.filterAccent).label,accentButtons)}
      ${group('category','Kategori','Semua kategori',chosen.filterCategory !== 'Semua' && lab.catalog.getCategoryMeta(chosen.filterCategory).label,categoryButtons)}
    </div>`;
  }

  function updateSearch(value, typing = false) {
    state.searchQuery = value;
    const input = document.getElementById('topic-search');
    if (input && input.value !== value) input.value = value;
    const clear = document.getElementById('clear-search');
    if (clear) clear.hidden = !value;
    const mobile = document.getElementById('mobile-filter-count');
    const count = lab.catalog.getActiveFilterCount();
    if (mobile) mobile.textContent = 'Saring' + (lab.catalog.getActiveFilterCount(false) ? ' · ' + lab.catalog.getActiveFilterCount(false) : '');
    const reset = document.getElementById('filter-reset');
    if (reset) reset.disabled = !count;
    const results = document.getElementById('catalog-results');
    if (results) {
      if (typing) lab.network.searchCatalog();
      else {
        clearTimeout(lab.network.connection.searchTimer);
        clearTimeout(lab.network.connection.catalogTimer);
        lab.network.connection.catalog = 'ready';
        lab.network.paintCatalog();
      }
      // Pencarian di topbar tetap dapat dipakai jauh di bawah awal daftar.
      if (catalogWide.matches && results.getBoundingClientRect().top < 62) {
        results.scrollIntoView({ block: 'start' });
      }
    }
  }

  async function checkCatalog(button) {
    if (button.disabled) return;
    const msg=button.parentElement.querySelector('[role=status]');
    const user=state.currentUserId;
    button.disabled=true;
    msg.textContent='Memeriksa katalog…';
    try {
      const data=await lab.call('/bootstrap');
      if (!button.isConnected || state.view!=='home' || user!==state.currentUserId) return;
      if (data.currentUserId!==user) { window.location.reload(); return; }
      if (!data.topics.length) {msg.textContent='Katalog sudah diperiksa.';return;}
      lab.inventory.applyCatalog(data);
      render();
      document.querySelector('[data-topic-button]')?.focus();
    } catch {msg.textContent='Katalog belum bisa dimuat. Periksa koneksi internet.';}
    finally { button.disabled=false; }
  }

  function renderCatalog() {
    if (lab.network.connection.catalog !== 'ready') return lab.network.catalogPlaceholder();
    if (!lab.catalog.getPublishedTopics().length && state.topics.some(t=>t.status==='published' && lab.network.audioUnreadable(t))) return '';
    if (!lab.catalog.getPublishedTopics().length) {
      const admin=lab.session.isAdminUser();
      const pending=state.topics.filter(t=>t.audioPending||t.audioMissing).length;
      return `<section class="lab-await">
        ${ai('audio-waveform',32)}
        <h2>Belum ada latihan yang terbit</h2>
        <p>${admin ? (pending ? pending+' draf menunggu rekaman. Pilih topik, unggah file audio, lalu terbitkan.' :
          'Buka Topik &amp; Audio untuk menyiapkan latihan pertama.') :
          'Cek lagi setelah pengelola menerbitkan rekaman pertama.'}</p>
        ${admin ? `<button type="button" data-lab-click="${bind('openAudioLibrary',()=>lab.topics.fromDashboard('all'))}">
            Buka Topik &amp; Audio ${ai('arrow-right',16)}</button>` :
          `<button type="button" data-lab-click="${bind('reloadTopics',function(){checkCatalog(this)})}">${ai('refresh-cw',16)} Periksa lagi</button>`}
        <div class="lab-empty-status" role="status"></div>
      </section>`;
    }
    const filtered = lab.catalog.getFilteredPublishedTopics();
    const activeCount = lab.catalog.getActiveFilterCount();
    const sig = [state.searchQuery, state.filterAccent, state.filterLevel, state.filterCategory, state.filterStatus, state.sortOrder].join('|');
    if (sig !== state.homeFilterSig) {
      state.homeFilterSig = sig;
      state.homeVisibleCount = lab.catalog.HOME_PAGE_SIZE;
    }
    const featured = !activeCount && state.sortOrder === 'disarankan' ? lab.catalog.getContinueTopic() : null;
    const remaining = featured ? filtered.filter(t => t.id !== featured.id) : filtered;
    if (featured && !remaining.length) return renderSpotlight(featured);
    const visible = remaining.slice(0, state.homeVisibleCount);
    // Active filter chips
    const activeChips = [];
    if (state.filterAccent !== 'Semua') {
      const a = lab.catalog.getAccentMeta(state.filterAccent);
      activeChips.push({
        label: `Aksen: ${a.label}`,
        clear: () => { state.filterAccent='Semua';render(); },
      });
    }
    if (state.filterLevel !== 'Semua') {
      activeChips.push({
        label: `Tingkat: ${state.filterLevel}`,
        clear: () => { state.filterLevel='Semua';render(); },
      });
    }
    if (state.filterCategory !== 'Semua') {
      const c = lab.catalog.getCategoryMeta(state.filterCategory);
      activeChips.push({
        label: `Kategori: ${c.label}`,
        clear: () => { state.filterCategory='Semua';render(); },
      });
    }
    if (state.filterStatus !== 'Semua') {
      activeChips.push({
        label: `Kemajuan: ${statusLabels[state.filterStatus]}`,
        clear: () => { state.filterStatus='Semua';render(); },
      });
    }
    const query=state.searchQuery.trim();
    const chips=!activeChips.length?'':`<div class="lab-chips flex flex-wrap items-center gap-2 mb-3">
      ${activeChips.map(ch=>`<button type="button" data-lab-click="${bind(31,ch.clear)}" aria-label="Hapus filter ${escapeHtml(ch.label)}"
        class="inline-flex items-center gap-2 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold">
        <span>${escapeHtml(ch.label)}</span>${ai('x',14)}</button>`).join('')}
      ${activeChips.length>1?`<button type="button" class="lab-text-action px-2" data-lab-click="${bind(32,()=>{
        state.filterAccent=state.filterLevel=state.filterCategory=state.filterStatus='Semua';
        refreshFilteredList();
      })}">Hapus filter</button>`:''}
    </div>`;
    if (!remaining.length) {
      const fallback = activeCount===1 && ({
        lulus:'Belum ada topik yang lulus. Jawab semua soal dengan benar untuk lulus.',
        'belum-lulus':'Belum ada kuis yang perlu diulang.',
        berlangsung:'Tidak ada kuis yang dijeda.'
      })[state.filterStatus];
      const empty = query?`Tidak ada topik yang cocok untuk “${escapeHtml(query)}”.` :
        fallback || 'Tidak ada topik yang cocok dengan filter ini.';
      return chips+`<div class="lab-empty" role="status"><p>${empty}</p>
        <button type="button" class="lab-text-action" data-lab-click="${bind(35,()=>{
          if (query) updateSearch(''); else lab.navigation.resetAllFilters();
          document.getElementById('topic-search')?.focus({preventScroll:true});
        })}">${query?'Hapus pencarian':'Tampilkan semua topik'}</button>
        </div>`;
    }
    const tools=remaining.length<2?'':`<div class="lab-order">
      <select aria-label="Urutkan daftar topik" data-lab-change="${bind(33, function(){state.sortOrder=this.value;render()})}">
        ${[['disarankan','Disarankan'],['terbaru','Terbaru'],['judul','Judul A–Z']].map(([id,name])=>
          `<option value="${id}" ${state.sortOrder===id?'selected':''}>${name}</option>`).join('')}
      </select>
      <button type="button" data-lab-click="${bind(34,lab.navigation.openRandomTopic)}"
        title="Pilih topik secara acak" aria-label="Acak topik, utamakan yang belum lulus">${ai('shuffle',16)}<span>Acak</span></button>
    </div>`;
    const more=remaining.length-visible.length;
    const counter=more ? `${visible.length} dari ${remaining.length} topik` : `${remaining.length} topik`;
    return `${chips}${featured?renderSpotlight(featured):''}
      <div class="lab-list-head">
        <h2 aria-live="polite">${featured?'Topik lainnya':query?'Hasil pencarian':'Daftar topik'}<span class="lab-list-count">${counter}</span></h2>
        ${tools}
      </div>
      <div class="lab-list">${visible.map(renderTopicCard).join('')}</div>
      ${more?`<div class="mt-4 text-center"><button type="button" id="home-show-more" class="lab-text-action"
        data-lab-click="${bind(36,lab.navigation.showMoreTopics)}">Tampilkan ${Math.min(more,lab.catalog.HOME_PAGE_SIZE)} topik lagi ${ai('chevron-down',16)}</button></div>`:
        remaining.length>lab.catalog.HOME_PAGE_SIZE?`<p id="home-list-end" tabindex="-1" class="mt-4 text-center text-sm text-slate-500">Semua ${remaining.length} topik sudah tampil.</p>`:''}`;
  }

  return {
    catalogWide, closeFilters, filterRailObserver, openFilters, refreshFilteredList, renderCatalog,
    renderFilterGroups, renderTopHeader, renderTopicSearch, resetFilterDraft, syncFilterRail,
    updateSearch, get filterDraft() { return filterDraft; }
  };
}
