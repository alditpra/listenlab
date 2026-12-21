<script>
  import { untrack } from 'svelte';
  import Timeline from './Timeline.svelte';
  import { listeningCue } from '../client/learn/lesson.js';
  let { app } = $props();
  const {
    state, getTopic, getAccentMeta, SPEEDS, formatSpeed, playSymbols, audioErrorPanel, getLevelMeta, ai
  } = untrack(() => app);
  const topic = getTopic();
  const acc = getAccentMeta(topic.accent);
  const lvl = getLevelMeta(topic.level);
</script>

<main class="lab-player min-h-screen bg-canvas">
  <div class="lab-player-sheet">
    <div class="lab-player-top">
      <button type="button" onclick={state.previewMode ? app.exitPreview : app.goHome}>
        {@html ai('arrow-left',17)}
        {state.editorPreview ? 'Editor' : state.previewMode ? 'Pengelola' : 'Kembali'}
      </button>
      <span>{acc.label} · {lvl.label}</span>
    </div>

    {#if state.previewMode}
      <p class="lab-preview-note">Pratinjau pengelola. Nilai kuis ini tidak disimpan.</p>
    {/if}

    <section class="lab-stage" aria-labelledby="player-heading">
      <h1 id="player-heading">{topic.title}</h1>
      <p class="lab-player-cue">{listeningCue(topic)}</p>
      <div class="lab-transport">
        <button type="button" class="lab-seek" onclick={() => app.rewind5()} aria-label="−5 dtk, Mundur 5 detik">
          {@html ai('rotate-ccw',21)}<span>−5 dtk</span>
        </button>
        <button type="button" class="lab-main-play" data-play="play"
                aria-label={state.isPlaying ? 'Jeda' : 'Putar'}
                onclick={() => app.togglePlay()}>
          {@html playSymbols('w-10 h-10')}
        </button>
        <button type="button" class="lab-seek" onclick={() => app.forward5()} aria-label="+5 dtk, Maju 5 detik">
          {@html ai('rotate-cw',21)}<span>+5 dtk</span>
        </button>
      </div>

      <Timeline {app} />
      {@html audioErrorPanel()}

      <div class="lab-audio-options">
        <button type="button" class="lab-restart" onclick={() => app.restartAudio()} title="Putar dari awal (R)">
          {@html ai('repeat',16)}Dari awal
        </button>
        <div class="lab-speeds" role="group" aria-label="Kecepatan pemutaran">
          {#each SPEEDS as speed, index}
            <button type="button" data-speed-index={index} onclick={() => app.setSpeedIndex(index)}
                    aria-pressed={state.speedIndex === index} aria-label="Kecepatan {formatSpeed(speed)}">
              {formatSpeed(speed)}
            </button>
          {/each}
          <span class="lab-speed-highlight" aria-hidden="true">
            {#each SPEEDS as speed}<span>{formatSpeed(speed)}</span>{/each}
          </span>
        </div>
      </div>
    </section>

    <div class="lab-controls">
      {#if state.quizInProgress}
        <button type="button" class="lab-quiz-start" onclick={() => app.continueQuiz()}>
          Lanjut kuis · Soal {state.quizIndex + 1}/{topic.quiz.length} {@html ai('arrow-right',17)}
        </button>
        <p>
          {state.previewMode ? 'Kuis pratinjau.' : app.pauseSaved ? 'Jawaban tersimpan di tab ini.' : 'Jawaban tersedia sampai halaman dimuat ulang.'}
          <button type="button" onclick={() => app.restartQuizFromPlayer()} class="min-h-[44px] px-2 font-bold underline underline-offset-2">Ulangi dari awal</button>
        </p>
      {:else}
        <button type="button" class="lab-quiz-start" onclick={() => app.startQuiz()}>
          Mulai kuis · {topic.quiz.length} soal {@html ai('arrow-right',17)}
        </button>
        <p data-listen-hint>Jawab {topic.quiz.length} dari {topic.quiz.length} soal dengan benar untuk lulus.</p>
      {/if}
      <div class="lab-shortcuts" aria-label="Pintasan keyboard">
        <span><kbd>Spasi</kbd> Putar</span>
        <span><kbd>← →</kbd> 5 dtk</span>
        <span><kbd>R</kbd> Ulang</span>
        <span><kbd>[ ]</kbd> Kecepatan</span>
      </div>
    </div>
  </div>
</main>
