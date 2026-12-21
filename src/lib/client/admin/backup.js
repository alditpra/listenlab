import { KEYS, writeStorage } from '../shared/storage.js';
import { normalizeStoredTopic, recordingTopics } from '../shared/model.js';
import { ai, escapeHtml, formatBytes, formatDateTime, formatTime } from '../shared/format.js';

export function createBackup(lab) {
  const { bind, call, render, state } = lab;
  function exportBackupJson() {
    if (!lab.session.requireAdmin()) return;
    const {topics,accents,categories} = lab.inventory.catalogSnapshot;
    const data={app:'ListenLab',version:21,topics,accents,categories};
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    link.download = 'ListenLab-'+new Date().toISOString().slice(0,10)+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    state.lastBackupAt = Date.now();
    writeStorage(KEYS.lastBackupAt,state.lastBackupAt);
    render();
  }

  async function importBackupFile(file) {
    if (!file || !lab.session.requireAdmin()) return;
    try {
      if (file.size > 6000000) throw new Error('File terlalu besar.');
      const data=JSON.parse(await file.text());
      if (data.app!=='ListenLab' || ![12,13,17,21].includes(data.version) ||
          ![data.accents,data.categories,data.topics].every(Array.isArray)) throw new Error('Format cadangan tidak sesuai.');
      confirmRestore(data,false);
    } catch (err) { lab.ui.showToast('Gagal membaca cadangan. '+err.message); }
  }

  function confirmRestore(data,reset) {
    lab.ui.askConfirm({
      title:reset?'Kembalikan materi awal?':'Pulihkan materi?',
      message:data.topics.length+' topik akan menggantikan katalog aktif. Topik tanpa rekaman menjadi draf. Akun, nilai, dan file di R2 tetap tersimpan.',
      danger:true,confirmLabel:'Ganti materi',
      onConfirm: async () => {
        try {
          const {files} = await call('/admin/recordings');
          const available=new Set(files.map(f=>f.id));
          const items=data.topics.map(normalizeStoredTopic);
          for(const t of recordingTopics(items)) {
            if(t.audioId && !available.has(t.audioId)) {
              Object.assign(t,{audioId:'',audioUrl:'',audioMissing:true,audioPending:false,status:'draft',durationSec:0,audioSize:0,audioName:''});
            }
          }
          Object.assign(state,{topics:items,accents:data.accents,categories:data.categories});
          if (!await lab.inventory.saveCatalog()) return;
          state.backupFeedback={type:'success',message:'Materi sudah diperbarui. Akun dan nilai tetap tersimpan.'};
          lab.quiz.dropPauses(()=>true);
          render();
        } catch(error) { lab.inventory.applyCatalog(lab.inventory.catalogSnapshot); render(); lab.ui.showToast(error.message); }
      }
    });
  }

  async function resetDefaultData() {
    if (!lab.session.requireAdmin()) return;
    try {
      const response=await fetch('/seed.json');
      if (!response.ok) throw new Error();
      confirmRestore(await response.json(),true);
    } catch { lab.ui.showToast('Gagal memuat materi awal.'); }
  }

  function renderRecordingLibrary() {
    const all = recordingTopics(state.topics);
    const recordings = [...new Map(all.filter(t=>t.audioId).map(t=>[t.audioId,t])).values()];
    const bytes = recordings.reduce((n,t)=>n + (t.audioSize || 0),0);
    const available = recordings.filter(t=>t.audioUrl?.startsWith('/api/audio/')).length;
    return `<article class="ll-card ll-panel ll-library">
      <div class="ll-panel-head">
        <h2>File rekaman</h2><span class="ll-tile green">${ai('audio-lines')}</span>
      </div>
      <p>${recordings.length ? available+' dari '+recordings.length+' file terhubung ke R2 · '+(formatBytes(bytes) || '0 KB')+' tercatat' : 'Belum ada file rekaman'}</p>
      <p>File audio disimpan terpisah dari JSON. Unduh setiap rekaman untuk melengkapi cadangan.</p>
      ${recordings.length ? `<details><summary>Lihat rekaman (${recordings.length})</summary>
        ${recordings.map(t=>`<div class="ll-record">
          <span><b>${escapeHtml(t.audioName || t.title)}</b>
          <small>${escapeHtml(t.title)} · ${formatBytes(t.audioSize) || 'Ukuran tidak diketahui'} · ${formatTime(t.durationSec)}</small></span>
          ${t.audioUrl?.startsWith('/api/audio/') ? `<a href="${escapeHtml(t.audioUrl)}" download="${escapeHtml(t.audioName || 'rekaman')}">
            ${ai('download',16)} Unduh</a>` : `<button type="button" class="ll-link" data-lab-click="${bind(46, function(event) { lab.editor.openAdminTopicModal(t.id,'audio') })}">Periksa audio</button>`}
        </div>`).join('')}
      </details>` : ''}
    </article>`;
  }

  function renderAdminBackup() {
    const local=recordingTopics(state.topics).filter(t=>t.audioId);
    const unique=new Set(local.map(t=>t.audioId)).size;
    return `<div class="ll-backups">
      <article class="ll-card ll-panel">
        <div class="ll-panel-head"><h2>Data aplikasi · JSON</h2><span class="ll-tile blue">${ai('database')}</span></div>
        <p>${state.topics.length} topik, ${state.accents.length} aksen, ${state.categories.length} kategori.</p>
        <p>${state.lastBackupAt?'Terakhir diunduh '+formatDateTime(state.lastBackupAt):'Belum pernah diunduh di browser ini.'}</p>
        <div class="ll-note">${ai('info')}<span>Hanya materi yang disertakan. Akun dan nilai tetap di database. ${unique ? unique+' file rekaman tidak disertakan.' : 'Rekaman tidak disertakan.'}</span></div>
        <button class="ll-btn primary" data-lab-click="${bind(47, function(event) { exportBackupJson() })}">${ai('download')} Unduh cadangan</button>
      </article>
      <article class="ll-card ll-panel"><div class="ll-panel-head"><h2>Pulihkan data</h2><span class="ll-tile purple">${ai('folder-open')}</span></div>
        <p>Pilih cadangan ListenLab. Kamu dapat memeriksa jumlah topik sebelum mengganti data aktif.</p>
        <p>Topik dengan file rekaman yang hilang akan masuk draf.</p>
        <button class="ll-btn" data-lab-click="${bind(48, function(event) { document.getElementById('backup-json-input').click() })}">${ai('upload')} Pilih file JSON</button>
        <input type="file" id="backup-json-input" hidden accept=".json,application/json" data-lab-change="${bind(49, function(event) { importBackupFile(this.files[0]);this.value='' })}"/>
      </article>
      ${renderRecordingLibrary()}
      ${state.backupFeedback?`<div role="status" class="ll-note ${state.backupFeedback.type==='error'?'red':'green'}">${ai(state.backupFeedback.type==='error'?'triangle-alert':'circle-check')} ${escapeHtml(state.backupFeedback.message)}</div>`:''}
      <article class="ll-card ll-panel ll-reset">
        <div><h2>Kembalikan data awal</h2><p>Ganti katalog dengan materi awal. Akun, nilai, dan berkas audio tetap tersimpan. Unduh cadangan terlebih dahulu.</p></div>
        <button class="ll-btn danger" data-lab-click="${bind(50, function(event) { resetDefaultData() })}">${ai('rotate-ccw')} Atur ulang data</button>
      </article></div>`;
  }

  return {
    renderAdminBackup
  };
}
