import { skills } from './practice.js';
import { ai, escapeHtml } from '../shared/format.js';

export function createQuizView(lab) {
  const { bind, render, state } = lab;
  function renderQuizProgress() {
    const total = state.quizItems.length;
    return `<div class="lab-quiz-track" aria-hidden="true"><span style="width:${100*(state.quizIndex+1)/total}%"></span></div>
      <span class="sr-only">Soal </span><span class="font-mono text-xs font-bold text-slate-500">${state.quizIndex+1}/${total}</span>`;
  }

  function renderQuizBody() {
    const q = state.quizItems[state.quizIndex];
    const total = state.quizItems.length;
    const answered = state.selectedAnswer !== null;
    const isCorrect = state.selectedAnswer === q.answer;
    const typeLabel=skills[q.skill]?.[0] || 'Paham Inti';
    return `
          <!-- Question Stage -->
          <div class="lab-question flex-1 flex flex-col">
            <div class="mb-2.5">
              <span class="text-xs font-semibold text-slate-600">
                ${typeLabel}
              </span>
            </div>

            <h2 tabindex="-1" class="text-base sm:text-lg font-extrabold text-ink leading-snug mb-4">
              ${escapeHtml(q.prompt)}
            </h2>

            <!-- Options (min-h-[54px]) -->
            <div class="${q.type === 'benar_salah' ? 'grid grid-cols-2 gap-3' : 'space-y-2.5'}">
              ${q.options
                .map((opt, idx) => {
                  let cls = 'bg-white border-slate-200 text-ink hover:border-slate-400';
                  if (answered) {
                    if (idx === q.answer) cls = 'bg-emerald-50 border-emerald-400 text-emerald-900';
                    else if (idx === state.selectedAnswer) cls = 'bg-rose-50 border-rose-400 text-rose-900';
                    else cls = 'bg-slate-50 border-slate-100 text-slate-400';
                  }
                  return `
                    <button
                      data-lab-click="${bind(37, function(event) { lab.quiz.submitQuizAnswer(idx) })}"
                      ${answered ? 'disabled' : ''}
                      aria-label="Pilihan ${String.fromCharCode(65 + idx)}: ${escapeHtml(opt)}${answered && idx === q.answer ? ' (jawaban benar)' : answered && idx === state.selectedAnswer ? ' (jawabanmu, kurang tepat)' : ''}"
                      class="w-full min-h-[54px] text-left px-3.5 rounded-xl border text-sm font-bold flex items-center gap-3 transition ${
                        answered ? 'cursor-default' : 'cursor-pointer'
                      } ${cls}"
                    >
                      <span aria-hidden="true" class="w-4 text-center text-xs font-semibold shrink-0">${String.fromCharCode(65 + idx)}</span>
                      <span class="flex-1 min-w-0">${escapeHtml(opt)}</span>
                      <span aria-hidden="true" class="w-4 h-4 shrink-0">${answered && idx === q.answer ? '<i data-lucide="check" class="w-4 h-4 text-emerald-600"></i>' : ''}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>

            ${
              answered
                ? `
                  <p id="quiz-feedback" role="status"
                     class="mt-3 text-sm font-bold ${isCorrect?'text-emerald-700':'text-rose-700'}">
                    ${isCorrect?'Benar':'Belum tepat'}
                  </p>
                `
                : ''
            }
          </div>

          <!-- Footer CTA -->
          <div class="mt-5 space-y-2.5">
            ${
              answered
                ? `
                  <button
                    data-lab-click="${bind(38, function(event) { lab.quiz.nextQuestion() })}"
                    data-focus-fallback aria-describedby="quiz-feedback"
                    class="w-full min-h-[52px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <span>${state.quizIndex + 1 < total ? 'Soal berikutnya' : 'Lihat hasil'}</span>
                    <i data-lucide="arrow-right" class="w-4 h-4"></i>
                  </button>
                `
                : ''
            }

            <div class="hidden md:flex items-center justify-center gap-3 text-[11px] font-medium text-slate-400">
              <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-500">Spasi</kbd> Putar</span>
              <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-500">1-3 / A-C</kbd> Jawab</span>
              <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-500">Enter</kbd> Lanjut</span>
            </div>
          </div>
    `;
  }

  function updateQuizBody(answered) {
    const body = document.getElementById('quiz-body');
    const progress = document.getElementById('quiz-progress');
    if (!body || !progress) { render(); return; }
    if (!answered) progress.innerHTML = renderQuizProgress();
    body.innerHTML = renderQuizBody();
    lab.ui.refreshIcons();
    const focus = body.querySelector(answered ? '[data-focus-fallback]' : 'h2');
    if (focus) {
      focus.focus({preventScroll:true});
      if(!answered) window.scrollTo?.(0,0);
      else focus.scrollIntoView({block:'nearest',behavior:'auto'});
    }
  }

  return {renderQuizBody, renderQuizProgress, updateQuizBody};
}
