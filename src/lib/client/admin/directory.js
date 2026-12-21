export function createDirectory(lab) {
  const { call, render, state } = lab;
  function getAllActivity(limit = 10) {
    return (state.summary?.activity || []).slice(0,limit);
  }

  function countAdmins() {
    return state.summary?.admins || 0;
  }

  async function changeUserRole(userId, nextRole) {
    if (!lab.session.requireAdmin()) return;
    const user = state.users.find((u) => u.id === userId);
    if (!user || !['learner', 'admin'].includes(nextRole) || user.role === nextRole) return;
    if (user.role === 'admin' && nextRole === 'learner' && countAdmins() <= 1) {
      lab.ui.showToast('Pengelola terakhir tidak bisa diubah jadi pelajar.');
      render();
      return;
    }
    if (!await lab.session.accountAction(userId,'role',{role:nextRole})) return;
    if (user.id === state.currentUserId && nextRole !== 'admin') {
      state.view = 'home';
      render();
      lab.ui.showToast('Akunmu sekarang jadi pelajar. Halaman Pengelola ditutup.');
      return;
    }
    render();
    lab.ui.showToast(`${user.name} sekarang jadi ${nextRole === 'admin' ? 'pengelola' : 'pelajar'}.`);
  }

  function resetUserProgress(userId) {
    if (!lab.session.requireAdmin()) return;
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;
    lab.ui.askConfirm({
      title: 'Kosongkan nilai pengguna ini?',
      message: `Nilai dan riwayat latihan ${user.name} akan dihapus. Akunnya tetap ada.`,
      confirmLabel: 'Ya, kosongkan',
      danger: true,
      onConfirm: async () => {
        if (!await lab.session.accountAction(userId,'reset')) return;
        lab.ui.showToast(`Nilai ${user.name} sudah dikosongkan.`);
      },
    });
  }

  function deleteUserAccount(userId) {
    if (!lab.session.requireAdmin()) return;
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;
    if (user.role === 'admin' && countAdmins() <= 1) {
      lab.ui.showToast('Pengelola terakhir tidak bisa dihapus.');
      return;
    }
    lab.ui.askConfirm({
      title: 'Hapus akun ini?',
      message: `Akun ${user.name} (${user.email}) beserta nilai dan riwayat latihannya akan dihapus selamanya.`,
      confirmLabel: 'Hapus akun',
      danger: true,
      onConfirm: async () => {
        const deletingSelf = user.id === state.currentUserId;
        if (!await lab.session.accountAction(userId,'delete')) return;
        lab.ui.showToast(deletingSelf ? 'Akunmu sudah dihapus. Sekarang kamu latihan tanpa akun.' : `Akun ${user.name} sudah dihapus.`);
      },
    });
  }

  let directoryRequest=0, directoryTimer=null;
  let firstPageAvailable=false;

  // Bootstrap already includes one bounded page for the admin. Reuse it once.
  function openDirectory() {
    if(!firstPageAvailable || state.adminUserSearch || state.adminUserRoleFilter!=='Semua') {
      return loadDirectory();
    }
    firstPageAvailable=false;
    publishDirectory();
  }

  function cancelDirectory() {
    clearTimeout(directoryTimer);
    directoryRequest++;
    state.directoryLoading=false;
  }

  function resetDirectory(data) {
    cancelDirectory();
    firstPageAvailable=!!data.summary;
    state.users=data.users;
    state.directoryTotal=data.total??data.users.length;
    state.directoryNext=data.next || null;
    state.directoryError='';
  }

  function scheduleDirectory() {
    cancelDirectory();
    state.directoryNext=null;
    state.directoryLoading=true;
    publishDirectory();
    directoryTimer=setTimeout(()=>loadDirectory(),250);
  }

  async function loadOverview() {
    firstPageAvailable=false;
    const owner=state.currentUserId;
    const summary=await call('/admin/overview');
    if(owner===state.currentUserId && lab.session.isAdminUser()) state.summary=summary;
  }

  async function loadDirectory(more=false) {
    if(!lab.session.isAdminUser() || (more && (!state.directoryNext || state.directoryLoading))) return;
    cancelDirectory();
    firstPageAvailable=false;
    const serial=directoryRequest;
    const owner=state.currentUserId;
    const active=()=>serial===directoryRequest && owner===state.currentUserId && lab.session.isAdminUser();
    const params=new URLSearchParams(more?state.directoryNext:{});
    if(state.adminUserSearch.trim()) params.set('q',state.adminUserSearch.trim());
    if(state.adminUserRoleFilter!=='Semua') params.set('role',state.adminUserRoleFilter);
    state.directoryError='';
    state.directoryLoading=true;
    if(!more) {
      state.users=[];
      state.directoryNext=null;
    }
    publishDirectory();
    try {
      const page=await call('/admin/users?'+params);
      if(!active()) return;
      state.users=more?[...state.users,...page.users]:page.users;
      state.directoryTotal=page.total;
      state.directoryNext=page.next;
    } catch(error) {
      if(active()) state.directoryError=error.message;
    } finally {
      if(active()) {
        state.directoryLoading=false;
        publishDirectory();
      }
    }
  }

  // Svelte subscribes only while the Users tab is mounted, keeping search focus.
  const watchers=new Set();

  function renderAdminUsersTab() {
    return {
      users:state.users, total:state.directoryTotal, more:!!state.directoryNext,
      lastAdmin:countAdmins()<=1, loading:state.directoryLoading, error:state.directoryError
    };
  }

  function watchDirectory(callback) {
    watchers.add(callback);
    callback(renderAdminUsersTab());
    return ()=>watchers.delete(callback);
  }

  function publishDirectory() {
    const page=renderAdminUsersTab();
    for(const update of watchers) update(page);
  }

  function searchDirectory(query) {
    state.adminUserSearch=query;
    scheduleDirectory();
  }

  function filterDirectory(role) {
    state.adminUserRoleFilter=role;
    return loadDirectory();
  }

  return {
    openDirectory, cancelDirectory, changeUserRole, countAdmins, deleteUserAccount, filterDirectory, getAllActivity,
    loadDirectory, loadOverview, renderAdminUsersTab, resetDirectory, resetUserProgress,
    searchDirectory, watchDirectory
  };
}
