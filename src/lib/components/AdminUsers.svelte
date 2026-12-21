<script>
  import { onMount, tick, untrack } from 'svelte';

  let { app } = $props();
  const { formatDateTime, ai } = untrack(() => app);
  const model = untrack(() => app.state);
  let page = $state.raw(untrack(() => app.renderAdminUsersTab()));

  onMount(() => app.watchDirectory(next => {
    page = next;
    tick().then(app.refreshIcons);
  }));

  function isProtected(user) {
    return user.role === 'admin' && page.lastAdmin;
  }

  async function showMore() {
    await app.loadDirectory(true);
    await tick();
    const target = document.getElementById('admin-users-show-more') ||
      document.getElementById('admin-users-list-end');
    target?.focus({ preventScroll: true });
  }
</script>

<div class="space-y-4">
  <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
    <p class="text-xs font-semibold text-slate-500">Akun pengelola terakhir tidak bisa dihapus.</p>
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative w-full sm:w-64">
        <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
        <input type="text" inputmode="search" aria-label="Cari pengguna" maxlength="255"
          placeholder="Cari nama atau email..." value={model.adminUserSearch}
          oninput={e => app.searchDirectory(e.currentTarget.value)}
          class="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold focus:outline-none focus:border-slate-900" />
      </div>
      <select aria-label="Saring pengguna menurut jenis akun" value={model.adminUserRoleFilter}
        onchange={e => app.filterDirectory(e.currentTarget.value)}
        class="min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700">
        <option value="Semua">Semua Jenis Akun</option>
        <option value="learner">Pelajar</option>
        <option value="admin">Pengelola</option>
      </select>
    </div>
  </div>
  <div id="admin-results" class="space-y-4" aria-busy={page.loading}>
    {#if page.error}
      <div role="alert" class="ll-empty">{page.error}
        <button class="ll-link" onclick={() => app.loadDirectory()}>Coba lagi</button>
      </div>
    {:else if page.loading && !page.users.length}
      <p role="status" class="text-xs font-bold text-slate-500">Memuat pengguna…</p>
    {:else}
      <p class="text-xs font-bold text-slate-500" aria-live="polite">Menampilkan {page.users.length} dari {page.total} pengguna</p>
      <div class="space-y-3">
        {#each page.users as user (user.id)}
          <article class="bg-white border border-slate-200 rounded-2xl p-4">
            <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              <div class="flex items-start gap-3 min-w-0">
                <span class="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center text-sm font-extrabold shrink-0">{user.name.trim().charAt(0).toUpperCase()}</span>
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <h3 class="text-sm font-extrabold text-ink truncate">{user.name}{#if user.id === model.currentUserId} <span class="text-slate-400 font-bold">(Kamu)</span>{/if}</h3>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold {user.role === 'admin' ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-600'}">
                      {user.role === 'admin' ? 'PENGELOLA' : 'PELAJAR'}
                    </span>
                  </div>
                  <p class="text-xs font-medium text-slate-500 truncate">{user.email}</p>
                  <p class="text-[11px] font-semibold text-slate-500 mt-2">
                    {user.stats.passed} topik lulus · {user.stats.sessions} latihan selesai · rata-rata nilai {user.stats.avgPercent == null ? '—' : Math.round(user.stats.avgPercent) + '%'} · {user.stats.lastActivity ? 'terakhir ' + formatDateTime(user.stats.lastActivity) : 'Belum ada aktivitas'}
                  </p>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <label class="inline-flex items-center gap-2 text-[11px] font-bold text-slate-500">
                  <span>Jenis akun</span>
                  <select aria-label="Jenis akun {user.name}" value={user.role}
                    onchange={e => app.changeUserRole(user.id, e.currentTarget.value)}
                    disabled={isProtected(user)} title={isProtected(user) ? 'Pengelola terakhir tidak bisa diubah' : undefined}
                    class="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 disabled:opacity-50">
                    <option value="learner">Pelajar</option>
                    <option value="admin">Pengelola</option>
                  </select>
                </label>
                <button onclick={() => app.resetUserProgress(user.id)} class="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  {@html ai('rotate-ccw',14)}
                  <span>Kosongkan Nilai</span>
                </button>
                <button onclick={() => app.deleteUserAccount(user.id)} aria-label="Hapus akun {user.name}"
                  disabled={isProtected(user)} title={isProtected(user) ? 'Pengelola terakhir tidak bisa dihapus' : undefined}
                  class="min-h-[44px] w-11 rounded-xl inline-flex items-center justify-center {isProtected(user) ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer'}">
                  {@html ai(isProtected(user) ? 'lock' : 'trash-2',16)}
                </button>
              </div>
            </div>
          </article>
        {/each}
        {#if !page.users.length}
          <div class="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs font-semibold text-slate-400">Tidak ada pengguna yang cocok.</div>
        {/if}
      </div>
      {#if page.more}
        <div class="text-center">
          <button id="admin-users-show-more" onclick={showMore} disabled={page.loading}
            class="min-h-[48px] px-6 rounded-full bg-white border border-slate-300 hover:border-slate-400 text-xs font-extrabold text-ink inline-flex items-center gap-2 transition cursor-pointer">
            {@html ai('chevron-down',16)}
            <span>Tampilkan Lagi · {Math.max(0,page.total - page.users.length)} pengguna tersisa</span>
          </button>
        </div>
      {:else if page.users.length > 20}
        <p id="admin-users-list-end" tabindex="-1" class="text-center text-[11px] font-semibold text-slate-400">Semua {page.users.length} pengguna sudah tampil.</p>
      {/if}
    {/if}
  </div>
</div>
