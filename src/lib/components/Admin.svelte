<script>
  import AdminUsers from './AdminUsers.svelte';
  import { untrack } from 'svelte';
  let { app } = $props();
  const {
    state, adminPages, adminNames, adminNumber, ai,
    renderAdminSummaryTab, renderAdminTopicsTab, renderAdminAccentsTab, renderAdminCategoriesTab,
    renderAdminBackup, getCurrentUser, renderNotice, transfer
  } = untrack(() => app);
  const tab=state.adminTab;
  const counts={topics:state.topics.length,accents:state.accents.length,categories:state.categories.length,users:(state.summary?.learners||0)+(state.summary?.admins||0)};
  const pages={summary:renderAdminSummaryTab,topics:renderAdminTopicsTab,
               accents:renderAdminAccentsTab,categories:renderAdminCategoriesTab,backup:renderAdminBackup};
  const user=getCurrentUser();
  const description={
    summary:'Katalog dan aktivitas pelajar.',
    topics:'Unggah rekaman, periksa soal, lalu terbitkan topik.',
    accents:'Pilih label aksen sesuai dengan rekaman.',
    categories:'Kelompokkan topik berdasarkan situasi sehari-hari.',
    users:'Kelola akses akun dan lihat perkembangan pelajar.',
    backup:'Kelola cadangan katalog dan unduh rekaman.',
  };
  const addActions=untrack(() => ({topics:['Tambah Topik',app.openAdminTopicModal], summary:['Tambah Topik',app.openAdminTopicModal],
    accents:['Tambah Aksen',app.openAccentModal],categories:['Tambah Kategori',app.openCategoryModal]}));
  const add=addActions[tab];
</script>

<div class="ll-admin">
  <aside class="ll-side">
    <div class="ll-brand">
      <span class="ll-brand-mark">{@html ai('audio-waveform',22)}</span><strong>ListenLab</strong>
      <span class="ll-role">Pengelola</span>
      <button type="button" class="ll-mobile ll-icon" onclick={() => app.toggleTheme()} aria-label="Ganti tema">{@html ai(state.theme==='dark'?'sun':'moon')}</button>
      <button type="button" class="ll-mobile ll-icon" onclick={() => { app.stopSample();app.toggleAdminMode() }} aria-label="Kembali belajar">{@html ai('graduation-cap',20)}</button>
      <button class="ll-mobile ll-icon ll-account" onclick={() => { app.stopSample();app.openProfile() }} aria-label="Profil pengelola">{@html ai('circle-user-round',21)}</button>
    </div>
    <nav aria-label="Navigasi pengelola" class="ll-nav">
      {#each adminPages as [key, name, icon, group], i}
        {#if !i || adminPages[i-1][3] !== group}<p class="ll-group">{group}</p>{/if}
        <button type="button" aria-current={tab === key ? 'page' : undefined} onclick={() => app.goAdmin(key)}>
          {@html ai(icon,18)} <span>{name}</span>
          {#if counts[key] != null}<small>{adminNumber(counts[key])}</small>{/if}
        </button>
      {/each}
    </nav>
    <div class="ll-side-end">
      <button class="ll-side-link" onclick={() => { app.stopSample();app.toggleAdminMode() }}>{@html ai('graduation-cap',19)} Mode belajar {@html ai('arrow-up-right',15)}</button>
      <button class="ll-side-link" onclick={() => app.toggleTheme()}>{@html ai(state.theme==='dark'?'sun':'moon',18)} Tema {state.theme==='dark'?'terang':'gelap'}</button>
    </div>
    <button class="ll-profile" onclick={() => { app.stopSample();app.openProfile() }} title="Buka profil pengelola">
      <span class="ll-avatar" aria-hidden="true">{user.name.slice(0,1).toUpperCase()}</span>
      <span><b>{user.name}</b><small>Pengelola</small></span><span class="sr-only">Buka profil</span>{@html ai('chevrons-up-down',16)}
    </button>
  </aside>
  <main class="ll-content ll-{tab}">
    <div class="ll-heading">
      <div><h1 tabindex="-1" id="admin-heading">{adminNames[tab]}</h1>
        <p>{description[tab]}</p></div>
      {#if add}
        <button type="button" class="ll-btn primary" data-focus-fallback onclick={() => add[1]()}>{@html ai('plus',18)} {add[0]}</button>
      {:else if tab === 'backup'}
        <button type="button" class="ll-link" onclick={app.testConnection}>{@html ai('flask-conical',16)} Uji koneksi</button>
      {/if}
    </div>
    <div data-delivery="admin" aria-live="polite">{@html renderNotice('admin')}</div>
    <div id="quick-transfer" role="status" class="ll-msg info" hidden={!transfer.quick}>{transfer.quick}</div>
    <div class="ll-area">
      {#if tab === 'users'}
        <AdminUsers {app} />
      {:else}
        {@html (pages[tab] || pages.summary)()}
      {/if}
    </div>
  </main>
</div>

{#if tab === 'backup'}
<dialog id="connection-test" aria-labelledby="network-test-label" aria-describedby="network-test-desc"
        class="bg-white border border-slate-200 rounded-xl text-ink p-5 sm:p-6 shadow-sm">
  <form method="dialog" onsubmit={e => { e.preventDefault(); app.setConnection(e.currentTarget.elements.mode.value); }}>
    <div class="flex items-center justify-between gap-3">
      <h2 id="network-test-label" class="text-lg font-extrabold">Uji koneksi</h2>
      <button type="button" onclick={e => e.currentTarget.closest("dialog").close()} aria-label="Tutup uji koneksi" class="w-11 h-11 flex items-center justify-center rounded-xl hover:bg-slate-100">
        <i data-lucide="x" aria-hidden="true" class="w-5 h-5"></i>
      </button>
    </div>
    <p id="network-test-desc" class="text-[13px] leading-relaxed text-slate-600 mt-1 mb-4"><span id="connection-health" role="status"></span> Simulasi koneksi hanya berlaku di tab ini.</p>
    <fieldset class="space-y-2">
      <legend class="sr-only">Kondisi koneksi</legend>
      <label><input type="radio" name="mode" value="normal" checked>
        <span><b>Normal</b><small>Gunakan koneksi perangkat.</small></span></label>
      <label><input type="radio" name="mode" value="slow">
        <span><b>Lambat</b><small>Periksa proses memuat, mengunggah, dan menyimpan.</small></span></label>
      <label><input type="radio" name="mode" value="offline">
        <span><b>Terputus</b><small>Coba latihan luring dan simpan draf tanpa menerbitkan.</small></span></label>
    </fieldset>
    <div class="flex flex-wrap justify-between items-center gap-2 mt-5">
      <button data-fail-load type="button" class="min-h-[44px] px-2 text-xs text-slate-600 font-bold hover:text-ink" onclick={() => app.setConnection('fail')}>Simulasikan katalog gagal dimuat</button>
      <button type="submit" class="ml-auto min-h-[44px] rounded-xl bg-slate-900 text-white px-5 text-sm font-bold">Terapkan</button>
    </div>
  </form>
</dialog>
{/if}
