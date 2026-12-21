<script>
  import { untrack } from 'svelte';
  let { app } = $props();
  const {
    state, getTopic, getAccentMeta, getNextPublishedTopic, renderNotice,
    ai, getCurrentUser, failedSaves, SESSION_KEYS
  } = untrack(() => app);
  const topic = state.resultTopic;
  const acc = getAccentMeta(topic.accent);
  const total = topic.total;
  const score = state.quizScore;
  const isPerfect = score === total;
  const nextTopic = getNextPublishedTopic();
  const available = state.previewMode || getTopic()?.status === 'published';
  const guest = !getCurrentUser() && !failedSaves.has(SESSION_KEYS.guestData);
</script>

<main class="lab-result min-h-screen flex items-center justify-center bg-canvas px-4 py-6">
  <div class="w-full max-w-md md:max-w-lg bg-white border border-slate-200 rounded-xl p-6 sm:p-7">
    <p class="lab-result-title">{acc.label} · {topic.title}</p>
    <h1 class="lab-result-score">{score} dari {total} jawaban benar</h1>
    <p class={['lab-result-status', {passed:isPerfect}]}>
      {@html ai(isPerfect ? 'circle-check' : 'rotate-ccw',17)}
      {isPerfect ? 'Lulus' : 'Belum lulus'}
    </p>

    {#if state.resultWarning}
      <div role="alert" class="mb-4 rounded-xl p-3 bg-amber-50 text-amber-800 text-sm">{state.resultWarning}</div>
    {:else if state.previewMode}
      <p class="lab-preview-note">Nilai pratinjau ini tidak disimpan.</p>
    {:else if !guest}
      <div data-delivery="result" aria-live="polite">{@html renderNotice('result')}</div>
    {/if}

    {#if !available}
      <p role="status" class="text-sm text-slate-600 mb-4">Topik ini sudah tidak tersedia di katalog.</p>
    {/if}
    <div class="lab-actions">
      {#if available}
        <button type="button" onclick={() => app.listenAgain()} data-focus-fallback
                class={{primary:!isPerfect || !nextTopic}}>
          {@html ai('headphones',17)} Dengarkan lagi
        </button>
        <button type="button" onclick={() => app.startQuiz()}>{@html ai('rotate-ccw',16)} Ulangi kuis</button>
      {/if}
      {#if nextTopic}
        <button type="button" onclick={() => app.openTopic(nextTopic.id)} class={['lab-next', {primary:isPerfect || !available}]}>
          <span><small>Topik berikutnya</small>{nextTopic.title}</span>{@html ai('arrow-right',18)}
        </button>
      {/if}
    </div>
    {#if !state.previewMode && !state.resultWarning && guest}
      <div class="lab-result-guest">
        <p>Nilai tamu hanya tersimpan di tab ini. Masuk untuk menyimpannya di profil.</p>
        <button type="button" onclick={() => app.openAuth('login')}>Masuk</button>
      </div>
    {/if}
    <button type="button" onclick={state.previewMode ? app.exitPreview : app.goHome}
            class="w-full min-h-[44px] text-[13px] font-semibold text-slate-600 hover:text-ink">
      {state.editorPreview ? 'Kembali ke editor' : state.previewMode ? 'Kembali ke pengelola' : 'Kembali ke daftar topik'}
    </button>
  </div>
</main>
