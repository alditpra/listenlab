<script>
  import { untrack } from 'svelte';
  import Timeline from './Timeline.svelte';
  let { app } = $props();
  const {
    state, getTopic, getAccentMeta, SPEEDS, formatSpeed,
    playbackLabel, playSymbols, audioErrorPanel, renderQuizProgress,
    renderQuizBody
  } = untrack(() => app);
  const topic = getTopic();
  const acc = getAccentMeta(topic.accent);
  const speedLbl = formatSpeed(SPEEDS[state.speedIndex]);
</script>

<div role="main" class="lab-quiz min-h-screen flex flex-col md:items-center md:justify-start md:px-6 md:py-5 bg-canvas">
  <div class="flex-1 md:flex-none w-full max-w-md md:max-w-xl mx-auto flex flex-col justify-between bg-canvas md:bg-white md:border md:border-slate-200 md:rounded-xl px-5 py-4 sm:px-7 sm:py-6">
    <div class="mb-5">
      <!-- Top Bar -->
      <div class="flex items-center justify-between gap-2 mb-3">
        <button
          onclick={() => app.backToPlayer()}
          class="min-h-[44px] inline-flex items-center gap-1.5 px-3 -ml-2 rounded-xl hover:bg-slate-200/60 text-xs font-bold text-slate-600 hover:text-ink transition cursor-pointer shrink-0"
        >
          <i data-lucide="arrow-left" class="w-4 h-4"></i>
          <span>Pemutar</span>
        </button>

        <div id="quiz-progress" aria-live="polite" class="flex items-center gap-2 flex-1 max-w-[160px] min-w-0">
          {@html renderQuizProgress()}
        </div>

        <span class="hidden sm:inline text-xs font-semibold text-slate-600">
          {acc.label}
        </span>
      </div>

      <h1 class="lab-quiz-title">{topic.title}</h1>
      <!-- Persistent Mini Audio Player (48px buttons + 44px scrubber hit area) -->
      <div class="lab-mini bg-slate-50 border border-slate-200/90 rounded-xl px-3 py-2 flex items-center gap-2">
        <button
          data-play="play" onclick={() => app.togglePlay()}
          aria-label={state.isPlaying ? 'Jeda' : 'Putar'}
          class="w-12 h-12 rounded-full bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center shrink-0 cursor-pointer transition"
        >
          {@html playSymbols('w-4 h-4')}
        </button>

        <button
          onclick={() => app.rewind5()}
          aria-label="-5 dtk, Mundur 5 detik"
          title="Mundur 5 detik"
          class="w-12 h-12 rounded-xl hover:bg-slate-100 text-slate-700 flex flex-col items-center justify-center shrink-0 cursor-pointer transition"
        >
          <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
          <span class="text-[10px] font-extrabold leading-none mt-0.5">-5 dtk</span>
        </button>

        <Timeline {app} compact />

        <button
          onclick={() => app.setSpeedIndex((state.speedIndex + 1) % SPEEDS.length)}
          data-speed-label title="Ubah kecepatan"
          class="min-h-[44px] w-[56px] px-1 rounded-xl bg-white border border-slate-200 font-mono text-[11px] font-bold text-slate-700 shrink-0 cursor-pointer"
        >
          {speedLbl}
        </button>
      </div>
      <p class="sm:hidden text-xs text-center text-slate-600 mt-2">{acc.label} · {topic.level}</p>
      <p data-player-status class="sr-only" aria-live="polite">{playbackLabel()}</p>
      {@html audioErrorPanel()}
    </div>

    {#if state.previewMode}
        <div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-800 flex items-center gap-2">
            <i data-lucide="eye" class="w-4 h-4 shrink-0"></i>
            <span>Sedang mencoba topik — jawaban kuis ini tidak disimpan sebagai nilai.</span>
          </div>
    {/if}

    <div id="quiz-body" class="contents">{@html renderQuizBody()}</div>
  </div>
</div>
