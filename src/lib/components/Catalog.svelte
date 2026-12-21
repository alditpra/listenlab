<script>
  import { untrack } from 'svelte';
  let { app } = $props();
  const {
    state, getActiveFilterCount, renderTopicSearch, renderTopHeader,
    catalogWide, renderFilterGroups, getCurrentUser, renderNotice, connection,
    renderCatalog, getPublishedTopics
  } = untrack(() => app);
  const activeCount = getActiveFilterCount();
  const hasLessons = getPublishedTopics().length > 0;
  const search = hasLessons ? renderTopicSearch() : '';
</script>

{#if hasLessons}<button type="button" class="lab-skip" onclick={() => app.skipToTopics()}>Lewati filter, ke daftar topik</button>{/if}
{@html renderTopHeader(catalogWide.matches ? search : '')}
<main class="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 lg:pt-6 pb-6">
  <div class="flex flex-col lg:flex-row gap-7 items-start">
    {#if hasLessons}
    <!-- Filter desktop, tanpa area gulir sendiri -->
    <aside id="topic-filters" aria-labelledby="filter-heading"
           class="hidden lg:block w-[260px] shrink-0 bg-white border border-slate-200 rounded-xl px-3">
      <div class="flex items-center justify-between gap-2 min-h-[52px] pl-2">
        <h2 id="filter-heading" class="flex items-center gap-2 text-sm font-extrabold text-ink">
          <i data-lucide="sliders-horizontal" class="w-4 h-4" aria-hidden="true"></i>
          Filter topik
        </h2>
        <button type="button" id="filter-reset" onclick={() => app.resetAllFilters()} disabled={!activeCount}
                aria-label="Reset semua filter dan pencarian"
                class="min-h-[44px] px-2 text-xs font-bold text-blue-700 enabled:hover:underline disabled:opacity-50">
          Reset
        </button>
      </div>
      {@html renderFilterGroups(true)}
    </aside>
    {/if}

    <!-- Right Main Catalog Area -->
    <div class={['flex-1 min-w-0 w-full', !hasLessons && 'lab-no-topics']}>
      <h1 class="text-lg sm:text-xl font-extrabold tracking-tight text-ink mb-4">Latihan mendengar</h1>
      {#if hasLessons && !getCurrentUser() && !state.guestBannerDismissed}
        <div class="lab-guest">
          <p class="flex-1 text-[13px]">Nilai tamu tersimpan di tab ini saja.</p>
          <button type="button" onclick={() => app.dismissGuestBanner()} aria-label="Tutup pemberitahuan"
                  class="w-11 h-11 rounded-xl hover:bg-white flex items-center justify-center shrink-0">
            <i data-lucide="x" class="w-4 h-4" aria-hidden="true"></i>
          </button>
        </div>
      {/if}
      <div data-delivery="home" aria-live="polite">{@html renderNotice('home')}</div>
      {#if hasLessons}
      <!-- Ponsel dan tablet menempatkan pencarian bersama tombol Saring. -->
      <div class="lg:hidden flex items-center gap-2.5 mb-3">
        <div id="mobile-search" class="min-w-0 flex-1">{@html catalogWide.matches ? '' : search}</div>
        <!-- Mobile/Tablet Filter Drawer Trigger -->
        <button
          id="open-filters" aria-haspopup="dialog" onclick={() => app.openFilters()}
          class="lg:hidden min-h-[48px] px-4 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-xs font-bold text-ink inline-flex items-center gap-2 shrink-0 transition cursor-pointer"
        >
          <i data-lucide="sliders-horizontal" class="w-4 h-4"></i>
          <span id="mobile-filter-count">Saring{#if getActiveFilterCount(false)} · {getActiveFilterCount(false)}{/if}</span>
        </button>

      </div>
      {/if}
      <div id="catalog-results" tabindex="-1" aria-label="Daftar topik" role="region" aria-busy={connection.catalog === 'loading'}>{@html renderCatalog()}</div>
    </div>
  </div>
</main>
