import { completeQuizCount, hasAudio, hasVocabulary, normalizeTopic } from '../shared/model.js';
import { LEVELS } from '../presets.js';
import { ai, escapeHtml, formatTime, getLevelMeta } from '../shared/format.js';

export function createTopics(lab) {
  const { bind, listen, render, state } = lab;
  async function duplicateAdminTopic(topicId) {
    if (!lab.session.requireAdmin()) return;
    const topic = lab.catalog.getTopic(topicId);
    if (!topic) return;
    const copy = JSON.parse(JSON.stringify(topic));
    delete copy.revision;
    copy.id = `topic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    copy.title = `${topic.title} (Salinan)`;
    copy.status = 'draft';
    copy.createdAt = Date.now();
    copy.updatedAt = Date.now();
    const idx = state.topics.findIndex((t) => t.id === topicId);
    state.topics.splice(idx + 1, 0, normalizeTopic(copy));
    if (!await lab.inventory.saveCatalog('topics',copy.id,{afterId:topicId})) return;
    render();
    lab.ui.showToast('Salinan topik sudah dibuat dan belum terbit.');
  }

  function deleteAdminTopic(topicId) {
    if (!lab.session.requireAdmin()) return;
    const topic = lab.catalog.getTopic(topicId);
    if (!topic) return;
    lab.audio.stopSample();
    lab.ui.askConfirm({
      title: 'Hapus topik ini?',
      message: `"${topic.title}" beserta kuisnya akan dihapus. Riwayat nilai tetap tersimpan.`,
      confirmLabel: 'Hapus topik',
      danger: true,
      onConfirm: async () => {
        state.topics = state.topics.filter((t) => t.id !== topicId);
        if (!await lab.inventory.saveCatalog('topics',topicId)) return;
        lab.inventory.releaseRecording(topic);
        lab.ui.showToast('Topik sudah dihapus.');
        render();
      },
    });
  }

  // Daftar topik pengelola setelah saringan + urutan pilihan.
  // Bawaan "terakhir diubah": yang baru disentuh selalu di atas,
  // penting saat topiknya sudah puluhan.
  function getAdminFilteredTopics() {
    const q = state.adminSearch.trim().toLowerCase();
    const list = state.topics.filter((t) => {
      if (state.adminFilterAccent !== 'Semua' && t.accent !== state.adminFilterAccent) return false;
      if (state.adminFilterStatus !== 'Semua' && t.status !== state.adminFilterStatus) return false;
      if (state.adminFilterLevel !== 'Semua' && t.level !== state.adminFilterLevel) return false;
      if (state.adminFilterAudio === 'mp3' && !hasAudio(t)) return false;
      if (state.adminQuality==='fullquiz' && completeQuizCount(t)<3) return false;
      if (state.adminQuality==='withvocab' && !hasVocabulary(t)) return false;
      if (state.adminQuality==='quiz' && completeQuizCount(t)>=3) return false;
      if (state.adminQuality==='vocab' && hasVocabulary(t)) return false;
      if (state.adminQuality==='revision' && !t.revision) return false;
      if (state.adminQuality==='content' && !lab.catalog.needsContent(t)) return false;
      if (state.adminFilterAudio==='unreadable' && !lab.network.audioUnreadable(t)) return false;
      if (state.adminQuality==='blocked' && lab.editor.canPublish(t)) return false;
      if (state.adminFilterAudio==='empty' && !t.audioPending) return false;
      if (state.adminFilterAudio === 'missing' && !t.audioMissing) return false;
      if (q && !lab.catalog.topicSearchText(t, true).includes(q) && !t.revision?.title.toLowerCase().includes(q)) return false;
      return true;
    });
    const orderIndex = new Map(state.topics.map((t, i) => [t.id, i]));
    if (state.adminSort === 'judul') {
      list.sort((a, b) => a.title.localeCompare(b.title, 'id'));
    } else if (state.adminSort === 'belum-lengkap') {
      list.sort(
        (a, b) =>
          lab.catalog.topicCompletenessIssues(b).length - lab.catalog.topicCompletenessIssues(a).length ||
          (b.updatedAt || 0) - (a.updatedAt || 0) ||
          orderIndex.get(a.id) - orderIndex.get(b.id)
      );
    } else {
      list.sort(
        (a, b) =>
          (b.updatedAt || 0) - (a.updatedAt || 0) ||
          orderIndex.get(a.id) - orderIndex.get(b.id)
      );
    }
    return list;
  }

  function toggleAdminTopicSelection(topicId) {
    if (!lab.session.requireAdmin()) return;
    const idx = state.adminSelectedTopics.indexOf(topicId);
    if (idx >= 0) state.adminSelectedTopics.splice(idx, 1);
    else state.adminSelectedTopics.push(topicId);
    refreshSelection();
  }

  function hiddenSelectionNote(topics) {
    const {shown}=adminListPage();
    const hidden=topics.filter(t=>!shown.has(t.id)).length;
    return hidden?' Termasuk '+hidden+' topik yang tidak terlihat di daftar saat ini.':'';
  }

  function bulkSetTopicStatus(status) {
    if (!lab.session.requireAdmin()) return;
    const targets = state.topics.filter(
      (t) => state.adminSelectedTopics.includes(t.id) && t.status !== status
    );
    if (!lab.editor.canChangePublication()) return;
    lab.audio.stopSample();
    if(status==='published' && targets.some(t=>!lab.editor.canPublish(t)||t.revision)){
      lab.ui.showToast('Ada draf yang belum siap. Periksa audio, soal, dan revisi terlebih dahulu.');
      return;
    }
    if (!targets.length) {
      lab.ui.showToast(
        status === 'published'
          ? 'Topik yang dipilih semuanya sudah terbit.'
          : 'Topik yang dipilih semuanya masih berupa draf.'
      );
      return;
    }
    lab.ui.askConfirm({
      title: status === 'published' ? 'Terbitkan topik terpilih?' : 'Jadikan belum terbit?',
      message:(status==='published' ? `${targets.length} topik akan terlihat oleh pelajar.` :
        `${targets.length} topik akan disembunyikan dari pelajar.`)+hiddenSelectionNote(targets),
      confirmLabel: status === 'published' ? `Terbitkan ${targets.length} topik` : `Sembunyikan ${targets.length} topik`,
      onConfirm: async () => {
        if (!lab.editor.canChangePublication()) return;
        targets.forEach((t) => {
          t.status = status;
          t.updatedAt = Date.now();
        });
        state.adminSelectedTopics = [];
        if (!await lab.inventory.saveCatalog('topics',targets.map(t=>t.id),{status})) return;
        lab.ui.showToast(
          status === 'published'
            ? `${targets.length} topik sekarang sudah terbit.`
            : `${targets.length} topik sekarang belum terbit.`
        );
        render();
      },
    });
  }

  function bulkDeleteTopics() {
    if (!lab.session.requireAdmin()) return;
    const targets = state.topics.filter((t) => state.adminSelectedTopics.includes(t.id));
    if (!targets.length) return;
    lab.audio.stopSample();
    lab.ui.askConfirm({
      title: `Hapus ${targets.length} topik?`,
      message: `${targets.length} topik terpilih beserta kuis dan nilainya di semua akun akan dihapus selamanya. Tindakan ini tidak bisa dibatalkan.`+hiddenSelectionNote(targets),
      confirmLabel: `Hapus ${targets.length} topik`,
      danger: true,
      onConfirm: async () => {
        const ids = new Set(targets.map((t) => t.id));
        state.topics = state.topics.filter((t) => !ids.has(t.id));

        state.adminSelectedTopics = [];
        if (!await lab.inventory.saveCatalog('topics',[...ids],{remove:true})) return;
        targets.forEach(lab.inventory.releaseRecording);
        lab.ui.showToast(`${targets.length} topik sudah dihapus.`);
        render();
      },
    });
  }

  function discardRevision(id) {
    const t=lab.catalog.getTopic(id);
    if(!lab.session.requireAdmin() || !t?.revision) return;
    lab.ui.askConfirm({title:'Buang revisi ini?',message:'Materi yang sudah tersimpan sebelumnya tetap tersedia. Revisi ini akan dihapus.',
      confirmLabel:'Buang revisi',danger:true,onConfirm: async () => {
        const copy=t.revision;
        delete t.revision;
        if (!await lab.inventory.saveCatalog('topics',id)) return;
        lab.inventory.releaseRecording(copy);
        render();
        lab.ui.showToast('Revisi dihapus.');
      }});
  }

  function toggleTopicStatus(id) {
    if (!lab.editor.canChangePublication()) return;
    if(!lab.session.requireAdmin()) return;
    const t=lab.catalog.getTopic(id);
    if(!t) return;
    lab.audio.stopSample();
    const publish=t.status!=='published';
    if(publish && (t.revision || !lab.editor.canPublish(t))) {
      lab.editor.openAdminTopicModal(id,'preview');
      lab.ui.showToast('Periksa draf ini sebelum menerbitkan.');
      return;
    }
    lab.ui.askConfirm({
      title:publish?'Terbitkan topik?':'Tarik topik ke draf?',
      message:publish?`“${t.title}” akan muncul di daftar latihan pelajar.`:`“${t.title}” tidak akan terlihat oleh pelajar sampai diterbitkan kembali. Nilai lama tetap tersimpan.`,
      confirmLabel:publish?'Terbitkan':'Tarik ke draf',
      onConfirm: async () => {
        if (!lab.editor.canChangePublication()) return;
        t.status=publish?'published':'draft';
        t.updatedAt=Date.now();
        if (!await lab.inventory.saveCatalog('topics',id)) return;
        render();
        lab.ui.showToast(publish?'Topik sudah terbit.':'Topik kembali ke draf.');
      }
    });
  }

  function previewAdminTopic(id) {
    if(!lab.session.requireAdmin()) return;
    const t=lab.catalog.getTopic(id);
    if(!t) return;
    lab.audio.stopSample();
    if(!lab.editor.canPublish(t)) {lab.editor.openAdminTopicModal(id,'preview');return;}
    state.adminScroll=window.scrollY||0;
    lab.navigation.openTopic(t.id,true);
    window.scrollTo?.(0,0);
  }

  // Ukur tinggi sebenarnya agar opsi tambahan, zoom, dan layar pendek tetap terjangkau.
  function syncAdminRail() {
    const rail=document.querySelector('.ll-side');
    if (!rail) return;
    rail.toggleAttribute('data-pin',rail.getBoundingClientRect().height<=document.documentElement.clientHeight);
  }

  const adminRailObserver=window.ResizeObserver?new ResizeObserver(syncAdminRail):null;

  listen(window, 'resize',syncAdminRail);

  function updateAdminResults() {
    const list = document.getElementById('admin-results');
    if (!list || state.view !== 'admin') return;
    if(state.adminTab!=='topics') return; list.innerHTML=renderAdminTopicsList();
    lab.ui.refreshIcons();
    if(state.adminTab==='topics')syncAdminTable();
  }

  function fromDashboard(filter) {
    resetAdminFilters(false);
    if (['empty','missing','mp3','unreadable'].includes(filter)) state.adminFilterAudio=filter;
    else if (['published','draft'].includes(filter)) state.adminFilterStatus=filter;
    else if(filter!=='all') state.adminQuality=filter;
    lab.admin.goAdmin('topics');
  }

  function resetAdminFilters(refresh=true) {
    state.adminFilterAccent=state.adminFilterLevel=state.adminFilterStatus=state.adminFilterAudio=state.adminQuality='Semua';
    state.adminSearch='';
    if(refresh){lab.audio.stopSample();render();}
  }

  function adminFilters() {
    return [
      ['adminFilterAccent','Aksen',state.accents.map(a=>[a.id,a.label])],
      ['adminFilterStatus','Status',[['published','Terbit'],['draft','Draf']]],
      ['adminFilterLevel','Level',LEVELS.map(l=>[l.id,l.label])],
      ['adminFilterAudio','Audio',[['mp3','Sudah diunggah'],['missing','Rekaman hilang'],['unreadable','Belum terbaca'],['empty','Belum diunggah']]],
      ['adminQuality','Isi',[['fullquiz','Kuis 3 soal lengkap atau lebih'],['withvocab','Dengan kosakata'],['quiz','Kuis di bawah 3 soal'],['vocab','Tanpa kosakata'],['revision','Ada revisi'],['content','Materi belum lengkap'],['blocked','Belum siap terbit']]]
    ];
  }

  function setAdminFilter(key,value) {
    if(!adminFilters().some(([k])=>k===key)) return;
    lab.audio.stopSample();state[key]=value;
    render();
  }

  function renderAdminTopicsTab() {
    const filters=adminFilters(), active=filters.filter(([key])=>state[key]!=='Semua');
    return `<div class="ll-topics-panel">
      <div class="ll-tools">
        <label class="ll-search">${ai('search',18)}
          <input id="admin-search" type="search" aria-label="Cari topik, aksen, atau kosakata"
            placeholder="Cari topik, aksen, atau kata…" value="${escapeHtml(state.adminSearch)}"
            data-lab-input="${bind(57, function(event) { state.adminSearch=this.value;lab.audio.stopSample();updateAdminResults() })}"/>
        </label>
        <button class="ll-btn" data-lab-click="${bind(58, function(event) { state.adminFiltersOpen=!state.adminFiltersOpen;render() })}"
          aria-controls="admin-filters" aria-expanded="${!!state.adminFiltersOpen}">${ai('sliders-horizontal',16)} Filter
          ${active.length?`<span class="ll-count">${active.length}</span>`:''}</button>
        <label class="ll-select">${ai('arrow-down-up',16)}
          <select aria-label="Urutkan topik" data-lab-change="${bind(59, function(event) { state.adminSort=this.value;lab.audio.stopSample();updateAdminResults() })}">
            ${[['diubah','Terakhir diubah'],['belum-lengkap','Belum lengkap'],['judul','Judul A–Z']].map(([v,s])=>
              `<option ${state.adminSort===v?'selected':''} value="${v}">${s}</option>`).join('')}
          </select>${ai('chevron-down',14)}
        </label>
      </div>
      <div id="admin-filters" class="ll-card ll-filters" ${state.adminFiltersOpen?'':'hidden'}>
        ${filters.map(([key,label,opts])=>`<label>${label}
          <select data-lab-change="${bind(60, function(event) { setAdminFilter(key,this.value) })}">
            ${[['Semua','Semua'],...opts].map(([id,name])=>`<option value="${escapeHtml(id)}" ${state[key]===id?'selected':''}>${escapeHtml(name)}</option>`).join('')}
          </select></label>`).join('')}
      </div>
      ${active.length?`<div class="ll-tags">${active.map(([key,label,opts])=>`
        <button class="ll-chip" data-lab-click="${bind(61, function(event) { setAdminFilter(key,'Semua') })}">${escapeHtml(opts.find(([id])=>id===state[key])?.[1]||label)} ${ai('x',14)}</button>`).join('')}
        <button class="ll-link" data-lab-click="${bind(62, function(event) { resetAdminFilters() })}">Hapus filter</button></div>`:''}
      <div id="sample-error" role="alert" hidden class="ll-note red"><span></span>
        <button class="ll-link" data-lab-click="${bind(63, function(event) { lab.audio.playSample(state.sampleId) })}">Coba lagi</button></div>
      <div id="admin-results">${renderAdminTopicsList()}</div></div>`;
  }

  function renderTopicRow(t,selected) {
    const key=t.id, title=escapeHtml(t.title), acc=lab.catalog.getAccentMeta(t.accent);
    const pub=t.status==='published', count=completeQuizCount(t), audio=hasAudio(t);
    const btn=(action,icon,text,cls='')=>`<button type="button" aria-label="${text} untuk ${title}" class="${cls}" data-lab-click="${bind(64, function(event) { setTopicMenu(this.closest('.ll-more'), false, true); action(key) })}">${ai(icon,16)} ${text}</button>`;
    return `<tr class="${selected?'is-checked':''}">
      <td class="ll-cell-check"><label class="ll-check"><input type="checkbox" ${selected?'checked':''}
        aria-label="Pilih topik ${title}" data-lab-change="${bind(65, function(event) { toggleAdminTopicSelection(key) })}"></label></td>
      <td class="ll-title-cell">
        <button class="ll-title-link" data-lab-click="${bind(66, function(event) { lab.editor.openAdminTopicModal(key) })}" title="Ubah ${title}">${title}</button>
        <small>${escapeHtml(lab.catalog.getCategoryMeta(t.category).label)}${t.revision?' · <b>Revisi tersimpan</b>':''}</small>
      </td>
      <td class="ll-accent-cell"><span class="ll-accent" title="${escapeHtml(acc.label)}">
        <i class="${acc.dot}"></i>${escapeHtml(acc.code||acc.label)}</span></td>
      <td class="ll-level-cell"><span class="ll-level">${escapeHtml(getLevelMeta(t.level).label)}</span></td>
      <td class="ll-audio-cell">
        <div class="ll-sound">${audio?`<button data-sample="${key}" data-play="play" data-title="${title}"
          data-lab-click="${bind(67, function(event) { lab.audio.playSample(key) })}" class="ll-play" title="Putar" aria-label="Putar audio ${title}">${lab.audio.playSymbols('w-3.5 h-3.5')}</button>`:
          `<button data-lab-click="${bind(68, function(event) { lab.editor.openAdminTopicModal(key,'audio') })}" class="ll-play ${t.audioMissing?'has-error':''}" aria-label="Unggah audio ${title}" title="Unggah rekaman">${ai('upload',15)}</button>`}
          <div class="${t.audioMissing?'ll-err':''}">${lab.catalog.audioNameFor(t)}<small>${audio?formatTime(t.durationSec):'Unggah'}</small></div>
        </div>
      </td>
      <td class="ll-quiz-cell"><span class="ll-quiz-count ${count<3?'low':''}" title="${count} soal lengkap">${count}<span class="ll-mobile"> soal</span></span></td>
      <td class="ll-status-cell"><span class="ll-pill ${pub?'green':'neutral'}"><i></i>${pub?'Terbit':'Draf'}</span></td>
      <td class="ll-actions-cell">
        <div class="ll-actions">
          <button class="ll-icon" title="${audio?'Pratinjau':'Lengkapi audio'}" aria-label="${audio?'Pratinjau':'Lengkapi rekaman untuk'} ${title}" data-lab-click="${bind(69, function(event) { if(audio)previewAdminTopic(key);else lab.editor.openAdminTopicModal(key,'audio') })}">${ai(audio?'eye':'pencil',18)}<span class="ll-mobile">${audio?'Pratinjau':'Lengkapi'}</span></button>
          <div class="ll-more">
            <button type="button" aria-controls="actions-${escapeHtml(key)}" aria-expanded="false" title="Opsi topik" aria-label="Tindakan lain untuk ${title}" class="ll-icon" data-lab-click="${bind(70, function(event) { prepareMenu(this) })}">${ai('ellipsis',19)}</button>
            <div class="ll-menu" id="actions-${escapeHtml(key)}" inert>
              ${btn(lab.editor.openAdminTopicModal,'pencil',t.revision?'Lanjutkan revisi':'Ubah topik')}
              ${btn(lab.editor.triggerQuickUpload,'upload',t.audioUrl?'Ganti rekaman':'Unggah rekaman')}
              ${btn(duplicateAdminTopic,'copy','Buat salinan')}
              ${btn(toggleTopicStatus,pub?'eye-off':'send',pub?'Tarik ke draf':'Terbitkan')}
              ${t.revision?btn(discardRevision,'undo-2','Buang revisi'):''}
              ${btn(deleteAdminTopic,'trash-2','Hapus topik','ll-err')}
            </div>
          </div>
        </div>
      </td>
    </tr>`;
  }

  function setTopicMenu(box, open, restore = false) {
    const trigger = box.querySelector('button[aria-expanded]');
    const menu = box.querySelector('.ll-menu');
    if (open) {
      const rect = trigger.getBoundingClientRect();
      const above = rect.top;
      const below = window.innerHeight - rect.bottom;
      const upwards = below < 285 && above > below;
      box.classList.toggle('open-up', upwards);
      menu.style.maxHeight = Math.max(64, Math.min(330, (upwards ? above : below) - 14)) + 'px';
    }
    box.toggleAttribute('data-open', open);
    trigger.setAttribute('aria-expanded', String(open));
    menu.inert = !open;
    if (restore) trigger.focus({ preventScroll: true });
  }

  function closeOtherMenus(target) {
    document.querySelectorAll('.ll-more[data-open]').forEach(box => {
      if (!box.contains(target)) setTopicMenu(box, false);
    });
  }

  function prepareMenu(trigger) {
    closeOtherMenus(trigger);
    const box = trigger.parentElement;
    setTopicMenu(box, !box.hasAttribute('data-open'));
  }

  listen(window, 'pointerdown', event => closeOtherMenus(event.target));
  listen(window, 'focusin', event => closeOtherMenus(event.target));

  function adminListPage() {
    const list=getAdminFilteredTopics();
    const sig=[state.adminSearch,state.adminFilterAccent,state.adminFilterStatus,state.adminFilterLevel,state.adminFilterAudio,state.adminQuality,state.adminSort].join('|');
    if(sig!==state.adminTopicsSig) {
      state.adminTopicsSig=sig;
      state.adminVisibleCount=lab.catalog.ADMIN_PAGE_SIZE;
    }
    const ids=new Set(state.topics.map(t=>t.id));
    state.adminSelectedTopics=state.adminSelectedTopics.filter(k=>ids.has(k));
    const visible=list.slice(0,state.adminVisibleCount);
    return {list,visible,shown:new Set(visible.map(t=>t.id))};
  }

  function changeSelection(mode) {
    const {list,visible,shown}=adminListPage();
    const ids=visible.map(t=>t.id), selected=state.adminSelectedTopics;
    if(mode==='all') state.adminSelectedTopics=list.map(t=>t.id);
    else if(mode==='only') state.adminSelectedTopics=selected.filter(id=>shown.has(id));
    else if(mode==='clear') state.adminSelectedTopics=[];
    else state.adminSelectedTopics=ids.every(k=>selected.includes(k)) ? selected.filter(k=>!shown.has(k)) : [...new Set([...selected,...ids])];
    refreshSelection();
  }

  function refreshSelection() {
    const cap=lab.ui.captureFocus();
    if(!document.getElementById('admin-results')) {render();return;}
    updateAdminResults();
    lab.ui.restoreFocus(cap);
  }

  function showMoreAdmin() {
    const next=state.adminVisibleCount;
    state.adminVisibleCount+=lab.catalog.ADMIN_PAGE_SIZE;
    updateAdminResults();
    document.querySelectorAll('.ll-title-link')[next]?.focus({preventScroll:true});
  }

  function renderAdminTopicsList() {
    const {list,visible,shown}=adminListPage();
    const sel=new Set(state.adminSelectedTopics);
    const count=sel.size, inView=visible.filter(t=>sel.has(t.id)).length, hidden=count-inView;
    const pageChecked=visible.length>0 && inView===visible.length;
    const canExpand=pageChecked && list.some(t=>!sel.has(t.id));
    return `<div class="ll-info-line">
        <span role="status">${visible.length} dari ${list.length} topik</span>
        ${list.length?`<button class="ll-link" data-lab-click="${bind(71, function(event) { changeSelection(canExpand?'all':'page') })}">
          ${canExpand?'Pilih semua '+list.length+' hasil':pageChecked?'Batalkan yang terlihat':'Pilih yang terlihat ('+visible.length+')'}</button>`:''}
      </div>
      ${count?`<div class="ll-bulk">
        <strong>${count} dipilih${hidden?` · <span>${hidden} tersembunyi</span>`:''}</strong>
        ${hidden?`<button class="ll-link" data-lab-click="${bind(72, function(event) { changeSelection('only') })}">Hanya yang terlihat (${inView})</button>`:''}
        <button class="ll-link" data-lab-click="${bind(73, function(event) { changeSelection('clear') })}">Batalkan semua</button>
        <div><button data-lab-click="${bind(74, function(event) { bulkSetTopicStatus('published') })}">Terbitkan</button>
          <button data-lab-click="${bind(75, function(event) { bulkSetTopicStatus('draft') })}">Tarik ke draf</button>
          <button class="ll-err" data-lab-click="${bind(76, function(event) { bulkDeleteTopics() })}">${ai('trash-2',15)} Hapus</button></div>
      </div>`:''}
      ${list.length?`<div class="ll-card ll-table-shell">
        <table class="ll-table" aria-label="Daftar topik dan audio">
          <thead><tr>
            <th><label class="ll-check"><input id="admin-check-page" type="checkbox" aria-label="Pilih seluruh baris yang terlihat" ${pageChecked?'checked':''} data-lab-change="${bind(77, function(event) { changeSelection('page') })}"></label></th>
            <th>Topik</th><th>Aksen</th><th>Level</th><th>Audio</th><th>Kuis</th><th>Status</th><th>Aksi</th>
          </tr></thead>
          <tbody>${visible.map(t=>renderTopicRow(t,sel.has(t.id))).join('')}</tbody>
        </table>
        ${visible.length<list.length?`<div class="ll-more-row"><button class="ll-link" data-lab-click="${bind(78, function(event) { showMoreAdmin() })}">Tampilkan lagi · ${list.length-visible.length} tersisa ${ai('chevron-down',15)}</button></div>`:''}
      </div>`:`<div class="ll-card ll-empty">${ai('search',25)}<strong>${state.topics.length?'Tidak ada topik yang cocok':'Belum ada topik'}</strong>
        ${state.topics.length?`<button class="ll-link" data-lab-click="${bind(79, function(event) { resetAdminFilters() })}">Atur ulang pencarian dan filter</button>`:'<p>Gunakan tombol Tambah Topik untuk membuat materi pertama.</p>'}</div>`}`;
  }

  let selectionObserver;

  function syncAdminTable() {
    selectionObserver?.disconnect();
    const bar=document.querySelector('.ll-bulk');
    if(bar && window.ResizeObserver) {
      const update=()=>bar.parentElement.style.setProperty('--ll-offset',bar.offsetHeight+'px');
      selectionObserver=new ResizeObserver(update);
      selectionObserver.observe(bar);
      update();
    }
    const box=document.getElementById('admin-check-page');
    if(box) {
      const checks=[...document.querySelectorAll('.ll-cell-check input')];
      box.indeterminate=checks.some(el=>el.checked) && !checks.every(el=>el.checked);
    }
    lab.audio.syncSample();
  }

  return {
    adminRailObserver, duplicateAdminTopic, fromDashboard, getAdminFilteredTopics,
    renderAdminTopicsTab, resetAdminFilters, setTopicMenu, syncAdminRail, syncAdminTable, toggleTopicStatus,
    get selectionObserver() { return selectionObserver; }
  };
}
