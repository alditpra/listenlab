import { completeQuizCount, hasVocabulary, hasAudio } from '../shared/model.js';
import { adminNumber, ai, escapeHtml, formatDateTime, formatSpeed } from '../shared/format.js';

export function createAdmin(lab) {
  const { bind, render, state } = lab;
  const adminPages = [
    ['summary', 'Ringkasan', 'layout-dashboard', 'Utama'],
    ['topics', 'Topik & Audio', 'audio-lines', 'Materi'],
    ['accents', 'Aksen', 'languages', 'Materi'],
    ['categories', 'Kategori', 'layers', 'Materi'],
    ['users', 'Pengguna', 'users', 'Manajemen'],
    ['backup', 'Cadangan Data', 'database', 'Manajemen'],
  ];
  const adminNames = {summary:'Ringkasan', topics:'Topik & Audio', accents:'Aksen', categories:'Kategori', users:'Pengguna', backup:'Cadangan Data'};

  function goAdmin(page) {
    if (!lab.session.requireAdmin() || !adminNames[page]) return;
    lab.audio.stopSample();
    state.adminTab=page;
    state.adminFiltersOpen=false;
    state.adminMenuTopicId=null;
    state.view='admin';
    render();
    if(page==='users') lab.directory.openDirectory();
    window.scrollTo?.(0,0);
    document.querySelector('.ll-nav [aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    document.getElementById('admin-heading')?.focus({preventScroll:true});
  }

  function renderAdminSummaryTab() {
    const all = state.topics;
    const count = predicate => all.filter(predicate).length;
    const stats = [
      ['Total topik', all.length, () => lab.topics.fromDashboard('all')],
      ['Terbit', count(t => t.status === 'published'), () => lab.topics.fromDashboard('published')],
      ['Ada rekaman', count(hasAudio), () => lab.topics.fromDashboard('mp3')],
      ['Pelajar', state.summary?.learners || 0, () => {
        state.adminUserRoleFilter = 'learner';
        state.adminUserSearch = '';
        goAdmin('users');
      }]
    ];
    const tasks = [
      ['Rekaman hilang', count(t => t.audioMissing), 'missing'],
      ['Belum ada rekaman', count(t => t.audioPending), 'empty'],
      ['Rekaman belum terbaca', count(lab.network.audioUnreadable), 'unreadable'],
      ['Materi belum lengkap', count(lab.catalog.needsContent), 'content'],
      ['Revisi tersimpan', count(t => t.revision), 'revision']
    ].filter(([, n]) => n > 0);
    const inventory = [
      ['Kuis lengkap (3 soal atau lebih)', count(t => completeQuizCount(t) >= 3), 'fullquiz'],
      ['Dengan kosakata', count(hasVocabulary), 'withvocab'],
      ['Draf', count(t => t.status === 'draft'), 'draft']
    ];
    const row = ([name, n, key], task = false) =>
      `<button type="button" class="ll-task${task && key !== 'revision' ? ' ll-attention' : ''}"
         data-lab-click="${bind(task ? 40 : 42, () => lab.topics.fromDashboard(key))}">
        <span>${name}</span><b>${adminNumber(n)} topik</b>${ai('chevron-right',15)}
      </button>`;
    const activity = lab.directory.getAllActivity(state.adminShowAllActivity ? 10 : 5);
    return `<div class="ll-stats ll-card">
      ${stats.map(([name,n,action]) => `<button type="button" class="ll-stat" data-lab-click="${bind(39,action)}">
        <span class="ll-stat-top">${name}</span><strong>${adminNumber(n)}</strong></button>`).join('')}
      </div>
      ${tasks.length ? '' : `<section class="ll-priorities ll-clean">
        ${ai(all.length?'check':'info',16)} <span>${all.length?'Tidak ada revisi atau perbaikan tertunda.':'Tambahkan topik pertama untuk mulai.'}</span>
      </section>`}
      <div class="ll-overview${tasks.length?' has-tasks':''}">
        ${tasks.length ? `<section class="ll-card ll-panel ll-priorities">
          <h2>Perlu perhatian</h2>${tasks.map(task=>row(task,true)).join('')}
        </section>` : ''}
        <section class="ll-card ll-panel ll-inventory">
          <h2>Isi katalog</h2>
          ${inventory.map(item => row(item)).join('')}
        </section>
      <section class="ll-card ll-panel ll-activity">
        <div class="ll-panel-head"><h2>Latihan terbaru</h2>
        ${lab.directory.getAllActivity(6).length>5?`<button class="ll-link" data-lab-click="${bind(43, function(event) { state.adminShowAllActivity=!state.adminShowAllActivity;render() })}">${state.adminShowAllActivity?'Ringkas':'Lihat 10 terbaru'}</button>`:''}</div>
        ${activity.length?activity.map(h=>`<div class="ll-activity-row">
          <span class="ll-avatar">${escapeHtml(h.userName.slice(0,1).toUpperCase())}</span>
          <div><strong>${escapeHtml(h.userName)}</strong><small>${escapeHtml(h.topicTitle)}</small></div>
          <span>${escapeHtml(h.accent||'')} · ${formatSpeed(h.speed)}</span>
          <time>${formatDateTime(h.completedAt)}</time>
          <span class="ll-pill ${h.total&&h.score===h.total?'green':'neutral'}">${h.score}/${h.total}</span>
        </div>`).join(''):`<div class="ll-empty">${ai('headphones',26)}<strong>Belum ada latihan yang selesai</strong>
          <p>Hasil kuis pelajar yang masuk ke akun akan muncul di sini.</p>
          <button class="ll-link" data-lab-click="${bind(44, function(event) { lab.audio.stopSample();lab.navigation.toggleAdminMode() })}">Buka mode belajar ${ai('arrow-right',15)}</button></div>`}
      </section>
      </div>
      <button class="ll-backup-link" data-lab-click="${bind(45, function(event) { goAdmin('backup') })}">${ai('database',15)}
        ${state.lastBackupAt?'Cadangan terakhir · '+formatDateTime(state.lastBackupAt):'Belum ada cadangan di browser ini'} ${ai('chevron-right',14)}</button>`;
  }

  return {
    adminNames, adminPages, goAdmin, renderAdminSummaryTab
  };
}
