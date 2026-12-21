<script>
  import { untrack } from 'svelte';
  let { app, compact = false } = $props();
  const { state, formatTime } = untrack(() => app);
  const fraction = Math.min(1, Math.max(0, state.currentTime / (state.duration || 1)));
</script>

<div class={['lab-timeline', {compact}]}>
  <div class="relative h-11 flex items-center">
    <div class="lab-track">
      <div data-scrubber-fill style="transform:scaleX({fraction})"></div>
    </div>
    <input
      data-scrubber-input type="range" min="0" max={state.duration || 1} step="0.1"
      value={state.currentTime} aria-label="Posisi suara"
      oninput={e => app.previewSeek(e.currentTarget.value)}
      onchange={e => app.seekTo(e.currentTarget.value)}
      onpointercancel={app.cancelSeek}
      onblur={e => app.finishSeek(e.currentTarget.value)}
      class="scrubber absolute inset-0 w-full h-full"
    />
  </div>
  <div class="lab-time-row">
    {#if !compact}
      <div class="lab-time-status">
        <p data-player-status aria-live="polite">{app.playbackLabel()}</p>
        <button type="button" data-slow-hint hidden onclick={() => app.applySlowNudge()}>Coba kecepatan 0,75×</button>
      </div>
    {/if}
    <span data-time-label class="font-mono">{formatTime(state.currentTime)} / {formatTime(state.duration)}</span>
  </div>
</div>
