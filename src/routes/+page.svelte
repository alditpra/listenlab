<script>
  import { onMount, flushSync } from 'svelte';
  import '../app.css';
  import Catalog from '#lib/components/Catalog.svelte';
  import Player from '#lib/components/Player.svelte';
  import Quiz from '#lib/components/Quiz.svelte';
  import Result from '#lib/components/Result.svelte';
  import Admin from '#lib/components/Admin.svelte';

  let frame = $state.raw(null);
  let issue = $state('');
  let lab;

  onMount(() => {
    let closed = false;
    async function start() {
      const { createLab } = await import('#lib/client/runtime.js');
      if (closed) return;
      lab = createLab(app => {
        if (!closed) flushSync(() => { frame = { app, view: app.state.view }; });
      });
      await lab.start();
    }
    start().catch(error => { if (!closed) issue = error.message; });
    return () => { closed = true; lab?.destroy(); };
  });
</script>

<svelte:head>
  <title>ListenLab · Latihan Mendengar Bahasa Inggris</title>
  <meta name="description" content="Latihan mendengar bahasa Inggris dengan beragam aksen, kosakata, dan kuis." />
</svelte:head>

<div id="app" class="min-h-screen flex flex-col">
  {#if issue}
    <div role="alert" class="m-auto p-6 max-w-md text-sm text-slate-600">
      <h1 class="text-lg font-extrabold text-ink mb-2">Katalog belum bisa dimuat</h1>
      <p>{issue}</p>
      <button class="ll-btn primary mt-4" onclick={() => location.reload()}>Coba lagi</button>
    </div>
  {:else if frame}
    {#key frame}
      {#if frame.view === 'player'}<Player app={frame.app} />
      {:else if frame.view === 'quiz'}<Quiz app={frame.app} />
      {:else if frame.view === 'result'}<Result app={frame.app} />
      {:else if frame.view === 'admin'}<Admin app={frame.app} />
      {:else}<Catalog app={frame.app} />{/if}
    {/key}
  {:else}
    <div role="status" class="m-auto p-6 flex items-center gap-3 text-sm font-semibold text-slate-500">
      <i data-lucide="loader-circle" class="w-5 h-5 animate-spin" aria-hidden="true"></i> Menyiapkan katalog…
    </div>
  {/if}
</div>

<!-- Modal & Drawer Root -->
<div id="modal-root"></div>
<div id="modal-exit" inert aria-hidden="true"></div>

<!-- Hidden Quick MP3 Upload Input for Admin Table -->
<input id="quick-mp3-input" type="file" accept=".mp3,.m4a,.wav,.ogg,.aac" class="hidden" tabindex="-1" aria-hidden="true" />

<div id="save-warning" hidden role="alert"
  class="fixed z-[100] left-3 right-3 bottom-3 max-w-lg mx-auto flex items-center gap-3 bg-amber-50 border border-amber-200 text-amber-800 shadow-lg rounded-2xl px-4 py-2 text-xs font-semibold">
  <span class="flex-1">Perubahan belum tersimpan. Periksa ruang penyimpanan dan izin browser sebelum menutup tab ini.</span>
  <button type="button" class="min-h-[44px] font-bold underline" onclick={() => lab.retrySave()}>Coba lagi</button>
</div>
<!-- Non-blocking Toast -->
<div
  id="toast"
  class="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none opacity-0 bg-slate-900 text-white text-xs font-semibold px-4 py-3 rounded-full shadow-lg max-w-[90vw] text-center"
  role="status"
  aria-live="polite"
></div>
