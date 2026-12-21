export function createSession(lab) {
  const { call, render, state } = lab;
  function getCurrentUser() {
    return state.viewer;
  }

  function isAdminUser(user = getCurrentUser()) {
    return Boolean(user && user.role === 'admin');
  }

  function syncActiveDataPointers() {
    const user = getCurrentUser();
    if (user) {
      user.progress = state.progress;
      user.history = state.history;
    } else {
      state.guestData.progress = state.progress;
      state.guestData.history = state.history;
    }
  }

  function activateUserData(user) {
    state.currentUserId = user ? user.id : null;
    state.viewer=user || null;
    if (!isAdminUser(user)) lab.network.resetSimulation();
    if(!user) {
      lab.directory.cancelDirectory();
      state.summary=null;
      state.users=[];
      state.directoryNext=null;
      state.directoryTotal=0;
      state.adminUserSearch='';
      state.adminUserRoleFilter='Semua';
      state.deferredCatalog=null;
    }
    state.progress = user ? user.progress : state.guestData.progress;
    state.history = user ? user.history : state.guestData.history;
  }

  let authenticating=false;

  async function submitAuth(ev) {
    ev?.preventDefault();
    if (authenticating) return;
    authenticating = true;
    const {email,name,password,mergeGuest} = state.authDraft;
    const button = ev?.currentTarget?.querySelector('button[type=submit]');
    if (button) button.disabled = true;
    try {
      await call('/auth/'+state.authMode,'POST',{email,name,password});
      await lab.inventory.bootstrap();
      const user = getCurrentUser();
      if (!user) throw new Error('Sesi belum tersimpan. Izinkan cookie lalu masuk lagi.');
      if (mergeGuest && state.guestData.attempts?.length) {
        for (const a of state.guestData.attempts) lab.progress.queue.put(user.id,{...a,epoch:user.epoch});
        state.guestData = {progress:{},history:[],attempts:[]};
        lab.progress.persistGuest();
      }
      state.authDraft = {email:'',name:'',password:'',mergeGuest:true};
      state.authModalOpen = false;
      state.authError = '';
      render();
      await lab.progress.syncAttempts();
    } catch (error) {
      state.authError = error.message;
      state.authDraft.password = '';
      lab.dialogs.renderModal();
    } finally { authenticating = false; if (button) button.disabled = false; }
  }

  async function logout() {
    try {
      await call('/auth/logout','POST',{});
      lab.audio.stopSample();
      lab.audio.stopAllAudio(true);
      state.profileModalOpen = state.authModalOpen = state.previewMode = false;
      state.view = 'home';
      state.topicId = null;
      state.users = [];
      state.topics = [];
      activateUserData(null);
      render();
      await lab.inventory.bootstrap();
      render();
      lab.ui.showToast('Sudah keluar. Nilai tamu hanya tersimpan di tab ini.');
    } catch (err) { lab.ui.showToast(err.message); }
  }

  async function accountAction(id,action,data={}) {
    try {
      await call('/admin/users/'+id+'/'+action,'POST',data);
      if(id===state.currentUserId) await lab.inventory.bootstrap();
      else await Promise.all([lab.directory.loadDirectory(),lab.directory.loadOverview()]);
      if (action !== 'role') lab.quiz.dropPauses(r=>r.owner===id);
      render();
      return true;
    } catch (error) {
      render();
      lab.ui.showToast(error.message);
      return false;
    }
  }

  function guestHasProgress() {
    return (
      Object.keys(state.guestData.progress || {}).length > 0 ||
      (state.guestData.history || []).length > 0
    );
  }

  function dismissGuestBanner() {
    state.guestBannerDismissed = true;
    lab.progress.persistGuest();
    render();
  }

  function openAuth(mode = 'login') {
    state.authMode = mode === 'register' ? 'register' : 'login';
    state.authError = '';
    state.authDraft = {
      name: state.authDraft.name || '',
      email: state.authDraft.email || '',
      password: '',
      mergeGuest: true,
    };
    state.profileModalOpen = false;
    state.authModalOpen = true;
    lab.dialogs.renderModal();
  }

  function closeAuth() {
    state.authModalOpen = false;
    state.authError = '';
    state.authDraft.password = '';
    lab.dialogs.renderModal();
  }

  function setAuthMode(mode) {
    state.authMode = mode === 'register' ? 'register' : 'login';
    state.authError = '';
    lab.dialogs.renderModal();
  }

  function openProfile(section = 'profile') {
    const user = getCurrentUser();
    if (!user) {
      openAuth('login');
      return;
    }
    state.profileDraftName = user.name;
    state.profileError = '';
    state.profileHistoryOnly = section === 'history';
    state.profileHistoryExpanded = false;
    state.authModalOpen = false;
    state.profileModalOpen = true;
    lab.dialogs.renderModal();
  }

  function closeProfile() {
    state.profileModalOpen = false;
    state.profileError = '';
    lab.dialogs.renderModal();
  }

  async function saveProfileName(ev) {
    if (ev) ev.preventDefault();
    const user = getCurrentUser();
    if (!user) return;
    const name = String(state.profileDraftName || '').trim();
    if (name.length < 2) {
      state.profileError = 'Nama paling sedikit 2 huruf.';
      lab.dialogs.renderModal();
      return;
    }
    try { user.name = (await call('/profile','PATCH',{name})).name; }
    catch (err) { state.profileError=err.message; lab.dialogs.renderModal(); return; }
    state.profileError = '';
    const account=state.users.find(row=>row.id===user.id);
    if(account) account.name=user.name;
    render();
    lab.ui.showToast('Namamu sudah diganti.');
  }

  function requireAdmin() {
    if (isAdminUser()) return true;
    lab.ui.showToast('Halaman Pengelola hanya bisa dibuka akun pengelola.');
    if (!getCurrentUser()) openAuth('login');
    return false;
  }

  function getUserStats(user) {
    if(user?.stats) return user.stats;
    const progress = user && user.progress ? user.progress : {};
    const history = user && user.history ? user.history : [];
    const passed = state.topics.filter((t) => {
      const rec = lab.catalog.progressFor(t, progress);
      return rec && t.quiz.length > 0 && rec.score >= t.quiz.length;
    }).length;
    const attempts = Object.values(progress).reduce(
      (sum, rec) => sum + (Number(rec.attempts) || 0),
      0
    );
    let avgPercent = null;
    if (history.length) {
      avgPercent =
        history.reduce((sum, h) => sum + (h.total ? (h.score / h.total) * 100 : 0), 0) /
        history.length;
    } else {
      const records = Object.values(progress).filter((r) => r.total > 0);
      if (records.length) {
        avgPercent =
          records.reduce((sum, r) => sum + ((r.lastScore ?? r.score) / r.total) * 100, 0) /
          records.length;
      }
    }
    return {
      passed,
      attempts,
      sessions: Math.max(attempts, history.length),
      avgPercent,
      lastActivity: history[0] ? history[0].completedAt : null,
    };
  }

  return {
    accountAction, activateUserData, closeAuth, closeProfile, dismissGuestBanner, getCurrentUser,
    getUserStats, guestHasProgress, isAdminUser, logout, openAuth, openProfile, requireAdmin,
    saveProfileName, setAuthMode, submitAuth, syncActiveDataPointers
  };
}
