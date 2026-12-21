import {skills, questionInfo} from '../learn/practice.js';
import { ai, escapeHtml, formatBytes, formatTime } from '../shared/format.js';
import { createEmptyQuizQuestion } from '../shared/model.js';
import { LEVELS, MAX_AUDIO_BYTES } from '../presets.js';

export function createEditorView(lab) {
  const { bind, state } = lab;
  function renderEditorPreview(d) {
    const {errors,cleanQuiz,cleanVocab}=lab.editor.collectTopic(d);
    const details=lab.editor.editorErrors(errors);
    const ready=!Object.keys(errors).length;
    const name=d.audioName || 'Rekaman';
    return `<div class="ll-preview">
      <div class="ll-panel-head"><h3>Periksa materi</h3>
        <span class="ll-pill ${ready?'green':'orange'}">${ready?'Siap terbit':'Belum lengkap'}</span></div>
      <div class="ll-proof">
        <span class="ll-proof-mark">${ai('audio-lines',30)}</span>
        <div><strong>${escapeHtml(d.title.trim()||'Draf tanpa judul')}</strong>
          <p>${escapeHtml(lab.catalog.getAccentMeta(d.accent).label)} · ${escapeHtml(d.level)} · ${escapeHtml(lab.catalog.getCategoryMeta(d.category).label)}</p></div>
      </div>
      <p>${ready?'Coba audio dan kuis seperti pelajar. Pratinjau tidak menyimpan nilai.':'Pilih bagian yang belum lengkap untuk memperbaikinya, atau simpan sebagai draf.'}</p>
      ${lab.editor.editorSections.slice(0,4).map(([key,label])=>`
        <button type="button" class="ll-preview-item" data-lab-click="${bind(88, function(event) { lab.editor.gotoEditor(key,true) })}">
          <span class="ll-tile ${details[key]?'orange':'green'}">${ai(details[key]?'circle-alert':'check',16)}</span>
          <span><b>${label}</b><small>${escapeHtml(details[key] || ({
            info:d.title,audio:name+' · '+formatTime(d.durationSec),
            words:cleanVocab.length?cleanVocab.length+' kata':'Opsional',quiz:cleanQuiz.length+' soal'
          })[key])}</small></span>${ai('chevron-right',15)}
        </button>`).join('')}
      ${ready?`<button type="button" class="ll-btn ll-launch" data-lab-click="${bind(89, function(event) { lab.editor.previewDraft() })}">${ai('play')} Buka tampilan pelajar</button>`:''}
    </div>`;
  }

  // Simpan alternatif di sesi editor saja saat jenis soal diganti.
  // Opsi dari jenis lain tidak ikut tersimpan dalam materi yang terbit.
  const alternateChoices=new WeakMap();

  function changeQuestionType(index,type) {
    const q=state.adminTopicDraft?.quiz[index];
    if (!q) return;
    const focus=Object.hasOwn(skills,type)?type:null;
    if(focus) type='paham_inti';
    if(!['benar_salah','tebak_kata','paham_inti'].includes(type)) return;
    if(focus)q.focus=focus;
    else delete q.focus;
    const wasBinary=q.type==='benar_salah';
    const binary=type==='benar_salah';
    if (binary!==wasBinary) {
      const other=alternateChoices.get(q) || createEmptyQuizQuestion(type);
      alternateChoices.set(q,{options:q.options,answer:q.answer});
      q.options=other.options;
      q.answer=other.answer;
    }
    q.type=type;
    lab.dialogs.renderModal();
  }

  function removeExerciseItem(section,index) {
    const draft=state.adminTopicDraft, question=section==='quiz';
    const items=draft?.[section], entry=items?.[index];
    if (!entry || (question && items.length<=1)) return;
    const remove=()=>{
      if (state.adminTopicDraft!==draft || items[index]!==entry) return;
      items.splice(index,1);
      if (state.checkEditor) state.adminFormErrors=lab.editor.collectTopic(draft).errors;
      lab.dialogs.renderModal();
      const next=document.getElementById((question?'question-':'word-')+Math.min(index,items.length-1));
      (next||document.getElementById(question?'add-question':'add-word'))?.focus();
    };
    const filled=question ? entry.prompt.trim() ||
      (entry.type!=='benar_salah' && entry.options.some(o=>o.trim())) || alternateChoices.has(entry) :
      entry.word.trim() || entry.meaning.trim();
    if (!filled) {remove();return;}
    lab.ui.askConfirm({
      title:question?`Hapus soal ${index+1}?`:`Hapus kata ${index+1}?`,
      message:(question?entry.prompt:entry.word) || 'Isian ini akan dihapus dari editor.',
      confirmLabel:question?'Hapus soal':'Hapus kata',danger:true,onConfirm:remove,
    });
  }

  function addExerciseItem(section) {
    const draft=state.adminTopicDraft;
    if (!draft) return;
    const question=section==='quiz';
    const items=draft[section];
    items.push(question?createEmptyQuizQuestion('paham_inti'):{word:'',meaning:''});
    lab.dialogs.renderModal();
    const next=document.getElementById((question?'question-':'word-')+(items.length-1));
    next?.focus({preventScroll:true});
    next?.scrollIntoView({block:'center'});
  }

  function syncDraftLabel() {
    const label=document.getElementById('draft-state');
    if(!label || !state.adminTopicDraft) return;
    const dirty=lab.editor.editorFingerprint()!==state.adminTopicSnapshot;
    const text=dirty?'Belum disimpan':state.adminTopicDraft.isNew?'Draf baru':'Tersimpan';
    if (label.textContent!==text) label.textContent=text;
    label.classList.toggle('changed',dirty);
  }

  function renderTopicEditor() {
    const d=state.adminTopicDraft,fe=state.adminFormErrors||{};
    const live=lab.catalog.getTopic(d.id)?.status==='published';
    const page=state.editorPage||'info';
    const issues=lab.editor.editorErrors(fe);
    const index=lab.editor.editorSections.findIndex(([key])=>key===page);
    const selected=!!lab.editor.draftFile;
    const sourceError=state.adminAudioError || fe.audio;
    const pages={
      info:()=>`                <div class="space-y-3">
                <label class="block text-xs font-extrabold text-ink">Informasi topik</label>
                <div>
                  <label for="admin-topic-title" class="block text-[11px] font-bold text-slate-600 mb-1">Judul topik</label>
                  <input
                    id="admin-topic-title"
                    data-autofocus
                    type="text"
                    placeholder="mis. Pesan Kopi di New York"
                    value="${escapeHtml(d.title)}"
                    aria-invalid="${fe.title ? 'true' : 'false'}"
                    data-lab-input="${bind(90, function(event) { state.adminTopicDraft.title=this.value })}"
                    class="w-full min-h-[46px] px-3.5 rounded-xl border ${fe.title ? 'border-rose-400' : 'border-slate-200'} text-sm font-semibold focus:outline-none focus:border-slate-900"
                  />
                  ${fe.title ? `<p role="alert" class="mt-1.5 text-xs font-bold text-rose-600">${escapeHtml(fe.title)}</p>` : ''}
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <span class="block text-[11px] font-bold text-slate-500 mb-1">Aksen Inggris</span>
                    <select
                      aria-label="Aksen Inggris"
                      data-lab-change="${bind(91, function(event) { state.adminTopicDraft.accent=this.value })}"
                      class="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
                    >
                      ${state.accents
                        .map((a) => `<option value="${a.id}" ${d.accent === a.id ? 'selected' : ''}>${escapeHtml(a.label)}</option>`)
                        .join('')}
                    </select>
                  </div>

                  <div>
                    <span class="block text-[11px] font-bold text-slate-500 mb-1">Tingkat</span>
                    <select
                      aria-label="Tingkat"
                      data-lab-change="${bind(92, function(event) { state.adminTopicDraft.level=this.value })}"
                      class="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
                    >
                      ${LEVELS.map((l) => `<option value="${l.id}" ${d.level === l.id ? 'selected' : ''}>${l.label}</option>`).join('')}
                    </select>
                  </div>

                  <div>
                    <span class="block text-[11px] font-bold text-slate-500 mb-1">Kategori</span>
                    <select
                      aria-label="Kategori"
                      data-lab-change="${bind(93, function(event) { state.adminTopicDraft.category=this.value })}"
                      class="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
                    >
                      ${state.categories
                        .map((c) => `<option value="${c.id}" ${d.category === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>`)
                        .join('')}
                    </select>
                  </div>
                </div>
              </div>`,
      audio:()=>`<div class="ll-recording">
        <h3>${escapeHtml(d.title.trim()||'Rekaman latihan')}</h3>
        <p>Gunakan satu rekaman untuk seluruh latihan.</p>
        <div id="recording-drop" class="${d.audioUrl?'has-recording':'needs-recording'}">
          ${d.audioUrl ? `<div class="ll-file-info">
            ${ai('audio-lines',23)}
            <div><strong>${escapeHtml(d.audioName || 'Rekaman')}</strong>
              <p>${formatTime(d.durationSec)} · ${formatBytes(d.audioSize)}</p>
            </div>
          </div>
          <audio controls preload="metadata" aria-label="Pratinjau rekaman" src="${escapeHtml(d.audioUrl)}"></audio>` :
          `${ai('upload',25)}<strong>${d.audioMissing?'File rekaman tidak ditemukan':'Pilih file audio'}</strong>
          <span class="ll-drag-hint">atau seret file ke sini</span>`}
          <div class="ll-choose">
            <button type="button" id="choose-recording" class="ll-btn ${d.audioUrl?'':'primary'}"
              aria-invalid="${!!sourceError}" aria-describedby="admin-audio-upload-help${sourceError?' recording-error':''}"
              data-lab-click="${bind(95, function(){document.getElementById('admin-audio-file-input').click()})}">
              ${ai(d.audioUrl?'replace':'folder-open',16)}${d.audioUrl?'Ganti file':'Pilih dari perangkat'}
            </button>
            ${selected?`<button type="button" class="ll-link" data-lab-click="${bind('undoRecording',lab.editor.undoRecording)}">Batalkan pilihan</button>`:''}
          </div>
          <input id="admin-audio-file-input" type="file" accept=".mp3,.m4a,.wav,.ogg,.aac" hidden
            data-lab-change="${bind(96,function(){lab.editor.handleDraftAudioFile(this.files[0]); this.value=''})}"/>
          <p id="admin-audio-upload-help">MP3, M4A, WAV, OGG, AAC · <span class="whitespace-nowrap">Maks. ${formatBytes(MAX_AUDIO_BYTES)}</span></p>
        </div>
        ${sourceError?`<p role="alert" id="recording-error">${escapeHtml(sourceError)}</p>`:''}
        <p role="status">${selected?'File diunggah saat kamu menyimpan draf atau menerbitkan topik.':
            d.audioId?'Rekaman tersimpan.':
            'Draf bisa disimpan tanpa rekaman. Lengkapi audio sebelum terbit.'}</p>
      </div>`,
      words:()=>`                <div>
                <div class="flex items-center justify-between mb-2">
                  <label class="text-xs font-extrabold text-ink">Kosakata (opsional)</label>
                  <button
                    type="button"
                    id="add-word" data-lab-click="${bind(100, function(event) { addExerciseItem('vocab') })}"
                    class="min-h-[36px] px-3 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    + Tambah Kata
                  </button>
                </div>
                <div class="grid grid-cols-[1fr_1fr_44px] gap-2 mb-1.5" aria-hidden="true">
                  <span class="text-[11px] font-bold text-slate-600">Kata Inggris</span>
                  <span class="text-[11px] font-bold text-slate-600">Arti singkat</span>
                  <span></span>
                </div>
                <div class="space-y-2">
                  ${(d.vocab || [])
                    .map(
                      (v, idx) => `
                    <div class="flex items-center gap-2">
                      <input
                        type="text"
                        id="word-${idx}" aria-label="Kata Inggris ${idx + 1}"
                        placeholder="mis. to-go"
                        value="${escapeHtml(v.word)}"
                        aria-invalid="${Boolean(v.word.trim()) !== Boolean(v.meaning.trim()) ? 'true' : 'false'}"
                        data-lab-input="${bind(101, function(event) { state.adminTopicDraft.vocab[idx].word=this.value })}"
                        class="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border ${Boolean(v.word.trim()) !== Boolean(v.meaning.trim()) ? 'border-rose-400' : 'border-slate-200'} text-xs font-semibold"
                      />
                      <input
                        type="text"
                        aria-label="Arti kata ${idx + 1}"
                        placeholder="mis. dibawa pulang"
                        value="${escapeHtml(v.meaning)}"
                        aria-invalid="${Boolean(v.word.trim()) !== Boolean(v.meaning.trim()) ? 'true' : 'false'}"
                        data-lab-input="${bind(102, function(event) { state.adminTopicDraft.vocab[idx].meaning=this.value })}"
                        class="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border ${Boolean(v.word.trim()) !== Boolean(v.meaning.trim()) ? 'border-rose-400' : 'border-slate-200'} text-xs font-semibold"
                      />
                      <button
                        type="button"
                        aria-label="Hapus kata ${idx + 1}"
                        data-lab-click="${bind(103, function(event) { removeExerciseItem('vocab',idx) })}"
                        class="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                      </button>
                    </div>`
                    )
                    .join('')}
                </div>
                ${fe.vocab ? `<p role="alert" class="mt-2 text-xs font-bold text-rose-600">${escapeHtml(fe.vocab)}</p>` : ''}
              </div>`,
      quiz:()=>`                <div>
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                  <div>
                    <label class="text-xs font-extrabold text-ink">Kuis · ${d.quiz.length} soal</label>
                    <p class="text-xs text-slate-500">Tulis pertanyaan sesuai rekaman dan tandai satu jawaban benar.</p>
                  </div>

                  <div class="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-lab-click="${bind(104, function(event) { lab.csv.downloadCsvTemplate() })}"
                      class="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <i data-lucide="download" class="w-3.5 h-3.5"></i>
                      <span>Contoh CSV</span>
                    </button>

                    <button
                      type="button"
                      data-lab-click="${bind(105, function(event) { document.getElementById('admin-csv-file-input').click() })}"
                      class="min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 hover:border-slate-400 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i>
                      <span>Impor CSV</span>
                    </button>
                    <input
                      id="admin-csv-file-input"
                      type="file"
                      accept=".csv,text/csv"
                      class="hidden"
                      tabindex="-1"
                      aria-hidden="true"
                      data-lab-change="${bind(106, function(event) { lab.csv.handleCsvImportFile(this.files[0]); this.value=''; })}"
                    />
                  </div>
                </div>

                <!-- Expandable CSV Format Guide -->
                <div class="mb-3">
                  <button
                    type="button"
                    data-lab-click="${bind(107, function(event) { state.csvGuideOpen=!state.csvGuideOpen;lab.dialogs.renderModal(); })}"
                    aria-expanded="${state.csvGuideOpen ? 'true' : 'false'}"
                    class="min-h-[44px] text-xs font-bold text-slate-500 hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                  >
                    <i data-lucide="${state.csvGuideOpen ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5"></i>
                    <span>Cara mengisi tabelnya</span>
                  </button>
                  ${
                    state.csvGuideOpen
                      ? `
                        <div class="mt-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                          <p class="font-mono text-[11px] text-slate-800 break-all">tipe,pertanyaan,opsi_a,opsi_b,opsi_c,jawaban_benar</p>
                          <p>Pilihan <b>tipe</b> meliputi <code>tebak_kata</code>, <code>benar_salah</code>, <code>paham_inti</code>, <code>angka</code>, <code>ungkapan</code>, <code>detail</code>, <code>alasan</code> dan <code>maksud</code>.</p>
                          <p>Isi <b>jawaban_benar</b> dengan <code>A</code>, <code>B</code>, <code>C</code>, atau tulisan pilihan yang sama persis (mis. <code>Benar</code>/<code>Salah</code>).</p>
                        </div>
                      `
                      : ''
                  }
                </div>

                <!-- CSV Import Summary Banner -->
                ${
                  state.csvImportFeedback
                    ? `
                      <div class="mb-3 p-3.5 rounded-2xl border text-xs ${
                        state.csvImportFeedback.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-rose-50 border-rose-200 text-rose-900'
                      }">
                        <p class="font-bold">${escapeHtml(state.csvImportFeedback.message)}</p>
                        ${
                          state.csvImportFeedback.details && state.csvImportFeedback.details.length
                            ? `
                              <ul class="mt-1.5 list-disc list-inside text-[11px] space-y-0.5 opacity-90">
                                ${state.csvImportFeedback.details.map((dt) => `<li>${escapeHtml(dt)}</li>`).join('')}
                              </ul>
                            `
                            : ''
                        }
                      </div>
                    `
                    : ''
                }

                ${fe.quizGeneral ? `<p role="alert" class="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700">${escapeHtml(fe.quizGeneral)}</p>` : ''}

                <!-- Manual Quiz Editor -->
                <div class="space-y-3">
                  ${d.quiz
                    .map(
                      (q, qIdx) => `
                    <div class="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                      <div class="ll-question-controls flex items-center justify-between gap-2">
                        <span class="text-[11px] font-extrabold text-slate-500">Soal ${qIdx + 1}</span>
                        <div class="flex items-center gap-2">
                          <select
                            aria-label="Jenis soal ${qIdx + 1}"
                            data-lab-change="${bind(108, function(event) { changeQuestionType(qIdx,this.value) })}"
                            class="min-h-[36px] px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold"
                          >
                            <option value="tebak_kata" ${q.type === 'tebak_kata' ? 'selected' : ''}>Tebak Kata</option>
                            <option value="benar_salah" ${q.type === 'benar_salah' ? 'selected' : ''}>Benar / Salah</option>
                            ${['inti','angka','ungkapan','detail','alasan','maksud'].map(k=>`<option value="${k}" ${q.type==='paham_inti' && questionInfo(q,qIdx).skill===k?'selected':''}>${skills[k][0]}</option>`).join('')}
                          </select>
                          ${
                            d.quiz.length > 1
                              ? `<button type="button" aria-label="Hapus soal ${qIdx+1}" data-lab-click="${bind(109, function(event) { removeExerciseItem('quiz',qIdx) })}" class="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center cursor-pointer"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>`
                              : ''
                          }
                        </div>
                      </div>

                      <div>
                        <label for="question-${qIdx}" class="lab-q-label">Pertanyaan</label>
                        <textarea id="question-${qIdx}" rows="2"
                          aria-label="Pertanyaan soal ${qIdx + 1}"
                          placeholder="Tulis pertanyaan singkat..."
                          aria-invalid="${fe.quiz && fe.quiz[qIdx] && fe.quiz[qIdx].prompt ? 'true' : 'false'}"
                          data-lab-input="${bind(110, function(event) { state.adminTopicDraft.quiz[qIdx].prompt=this.value })}"
                          class="w-full min-h-[44px] px-3 rounded-xl border ${fe.quiz && fe.quiz[qIdx] && fe.quiz[qIdx].prompt ? 'border-rose-400' : 'border-slate-200'} bg-white text-xs font-semibold"
                        >${escapeHtml(q.prompt || '')}</textarea>
                        ${fe.quiz && fe.quiz[qIdx] && fe.quiz[qIdx].prompt ? `<p role="alert" class="mt-1.5 text-xs font-bold text-rose-600">${escapeHtml(fe.quiz[qIdx].prompt)}</p>` : ''}
                      </div>

                      <div class="space-y-1.5">
                        <p class="lab-q-label">Tandai satu jawaban benar</p>
                        ${(q.options || ['', '', ''])
                          .map(
                            (opt, oIdx) => `
                          <div class="flex items-center gap-2">
                            <label class="lab-answer">
                            <input
                              type="radio"
                              aria-label="Tandai pilihan ${String.fromCharCode(65 + oIdx)} sebagai jawaban benar soal ${qIdx + 1}"
                              name="q-ans-${qIdx}"
                              ${Number(q.answer) === oIdx ? 'checked' : ''}
                              data-lab-change="${bind(111, function(event) { state.adminTopicDraft.quiz[qIdx].answer=oIdx })}"
                              class="w-4 h-4 accent-slate-900 cursor-pointer"
                              title="Tandai jawaban benar"
                            />
                            <span aria-hidden="true">${String.fromCharCode(65+oIdx)}</span></label>
                            <input
                              type="text"
                              aria-label="Pilihan ${String.fromCharCode(65 + oIdx)} soal ${qIdx + 1}"
                              placeholder="Pilihan ${String.fromCharCode(65 + oIdx)}"
                              value="${escapeHtml(opt)}"
                              ${q.type === 'benar_salah' ? 'readonly' : ''}
                              aria-invalid="${fe.quiz && fe.quiz[qIdx] && fe.quiz[qIdx].emptyOptions && fe.quiz[qIdx].emptyOptions.includes(oIdx) ? 'true' : 'false'}"
                              data-lab-input="${bind(112, function(event) { state.adminTopicDraft.quiz[qIdx].options[oIdx]=this.value })}"
                              class="flex-1 min-w-0 min-h-[40px] px-3 rounded-lg border ${fe.quiz && fe.quiz[qIdx] && fe.quiz[qIdx].emptyOptions && fe.quiz[qIdx].emptyOptions.includes(oIdx) ? 'border-rose-400' : 'border-slate-200'} bg-white text-xs font-medium"
                            />
                          </div>`
                          )
                          .join('')}
                        ${fe.quiz && fe.quiz[qIdx] && fe.quiz[qIdx].options ? `<p role="alert" class="text-xs font-bold text-rose-600">${escapeHtml(fe.quiz[qIdx].options)}</p>` : ''}
                      </div>

                    </div>`
                    )
                    .join('')}

                  <button
                    type="button"
                    id="add-question" data-lab-click="${bind(114, function(event) { addExerciseItem('quiz') })}"
                    class="w-full min-h-[44px] rounded-xl border border-dashed border-slate-300 hover:border-slate-500 text-xs font-bold text-slate-600 cursor-pointer"
                  >
                    + Tambah Soal
                  </button>
                </div>
              </div>`,
      preview:()=>renderEditorPreview(d)
    };
    return `<div class="ll-overlay" data-lab-click="${bind(115, function(event) { lab.editor.requestCloseAdminTopicModal() })}">
      <form id="topic-editor" class="ll-editor" role="dialog" tabindex="-1" aria-labelledby="editor-title" aria-modal="true"
        data-lab-click="${bind(116, function(event) { event.stopPropagation() })}" data-lab-input="${bind(117, function(event) { syncDraftLabel() })}" data-lab-change="${bind(118, function(event) { syncDraftLabel() })}" novalidate data-lab-submit="${bind(119, function(event) { event.preventDefault() })}">
        <header>
          <div><h2 id="editor-title">${d.isNew?'Tambah Topik':'Ubah Topik'}</h2>
            <small>${live?'Draf revisi tidak mengubah versi yang sedang terbit.':'Kamu bisa menyimpan draf kapan saja.'}</small>
          </div>
          <span id="draft-state" role="status"></span>
          <button type="button" class="ll-icon" data-lab-click="${bind(120, function(event) { lab.editor.requestCloseAdminTopicModal() })}" aria-label="Tutup editor">${ai('x',20)}</button>
        </header>
        <nav class="ll-steps" aria-label="Bagian editor">
          ${lab.editor.editorSections.map(([key,name,icon],i)=>`<button type="button" id="editor-nav-${key}"
            data-lab-click="${bind(121, function(event) { lab.editor.gotoEditor(key) })}" ${page===key?'aria-current="step"':''}>
            ${ai(icon,16)}<span class="ll-step-no">${i+1}</span> <span class="ll-step-name">${name}</span><span class="sr-only">, langkah ${i+1} dari 5${issues[key]?', belum lengkap':''}</span>${issues[key]?'<span class="ll-err" aria-hidden="true">!</span>':''}</button>`).join('')}
        </nav>
        <div class="ll-form" data-preserve-scroll>
          <div class="ll-form-content">
            ${issues[page] && page!=='audio'?`<div role="alert" class="ll-note red">${ai('circle-alert')} ${escapeHtml(issues[page])}</div>`:''}
            ${pages[page]()}
          </div>
        </div>
        <div id="editor-transfer" class="ll-transfer" role="status" hidden></div>
        <footer>
          <button type="button" class="ll-btn ll-draft" data-lab-click="${bind(123, function(event) { lab.editor.saveAdminTopic(event,'draft') })}">${ai('save',16)} Simpan Draf</button>
          ${page!=='preview'?`<button type="button" class="ll-btn primary" data-lab-click="${bind(122,()=>lab.editor.gotoEditor(lab.editor.editorSections[index+1][0]))}">${index===3?'Periksa materi':'Lanjut ke '+lab.editor.editorSections[index+1][1]} ${ai('arrow-right',16)}</button>`:
          `<button type="button" class="ll-btn primary" data-lab-click="${bind(125,event=>lab.editor.saveAdminTopic(event,'published'))}">${ai('send',16)} ${live?'Perbarui':'Terbitkan'}</button>`}
        </footer>
      </form>
    </div>`;
  }

  return {
    renderTopicEditor, syncDraftLabel
  };
}
