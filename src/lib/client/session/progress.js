import { outbox } from '../api.js';
import { KEYS, SESSION_KEYS } from '../shared/storage.js';

export function createProgress(lab) {
  const { call, render, state } = lab;
  const failedSaves = new Set();
  const queue = outbox();
  const pendingAttempts = (id = state.currentUserId) => queue.list(id);

  function persistGuest() {
    lab.session.syncActiveDataPointers();
    try {
      sessionStorage.setItem(SESSION_KEYS.guestData,JSON.stringify(state.guestData));
      sessionStorage.setItem(SESSION_KEYS.guestBannerDismissed,JSON.stringify(state.guestBannerDismissed));
      failedSaves.delete(SESSION_KEYS.guestData);
    } catch { failedSaves.add(SESSION_KEYS.guestData); }
    updateStorageWarning();
  }

  function updateStorageWarning() {
    if (queue.unsaved) failedSaves.add(KEYS.users);
    else failedSaves.delete(KEYS.users);
    const warning = document.getElementById('save-warning');
    if (warning) warning.hidden = !failedSaves.size;
  }

  function retrySave() {
    persistGuest();
    for (const a of pendingAttempts()) queue.put(state.currentUserId, a);
    updateStorageWarning();
    return syncAttempts();
  }

  async function syncAttempts() {
    const id = state.currentUserId;
    if (!id || lab.network.connection.syncing || lab.network.disconnected()) { lab.network.repaintNotices(); return; }
    lab.network.connection.syncing = true;
    lab.network.connection.syncUser = id;
    lab.network.repaintNotices();
    let profileUpdated=false;
    try {
      while (state.currentUserId === id && !lab.network.disconnected()) {
        const [attempt] = pendingAttempts(id);
        if (!attempt) break;
        try {
          const {profile} = await call('/attempts','POST',attempt);
          queue.remove(id,attempt.id);
          if (id === state.currentUserId && !pendingAttempts(id).length) {
            Object.assign(lab.session.getCurrentUser(),profile);
            lab.session.activateUserData(lab.session.getCurrentUser());
            profileUpdated=true;
          }
        } catch (error) {
          if (state.currentUserId !== id) break;
          if ([409,422].includes(error.status) && !error.message.includes('tab ini')) {
            queue.remove(id,attempt.id);
            if (attempt.id === state.resultEntryId) state.resultWarning = error.message;
            // Keep the completed review immutable, and never replace a quiz in progress.
            try {
              const data=await call('/bootstrap');
              if(data.currentUserId===id && id===state.currentUserId) {
                if(!pendingAttempts(id).length) {
                  Object.assign(lab.session.getCurrentUser(),data.currentUser || data.users.find(u=>u.id===id));
                  lab.session.activateUserData(lab.session.getCurrentUser());
                  profileUpdated=true;
                }
                if(error.status===409 && data.revision>=lab.inventory.catalogSnapshot.revision) {
                  state.deferredCatalog=data;
                  if(!state.quizInProgress && !state.adminTopicDraft && !lab.inventory.writing) lab.inventory.applyDeferredCatalog();
                }
              }
            } catch {}
            if(state.view==='result' || state.view==='home') render();
            lab.ui.showToast(error.message);
            continue;
          }
          lab.ui.showToast(error.message);
          if (error.status === 401) {
            state.users = [];
            state.topics = state.topics.filter(t=>t.status==='published').map(({revision, ...t})=>t);
            lab.session.activateUserData(null);
            if (state.view === 'admin') state.view = 'home';
            lab.session.openAuth('login');
            state.authError = error.message;
            render();
          }
          break;
        }
      }
    } finally {
      lab.network.connection.syncing = false;
      updateStorageWarning();
      lab.network.repaintNotices();
      if(profileUpdated && id===state.currentUserId) {
        if(lab.session.isAdminUser()) {
          lab.directory.loadOverview().then(()=>{
            if(id===state.currentUserId && state.view==='admin' && state.adminTab==='summary') render();
          }).catch(()=>{});
        }
        if(state.view==='home') render();
      }
      if (id !== state.currentUserId && state.currentUserId) syncAttempts();
    }
  }

  return {
    failedSaves, pendingAttempts, persistGuest, queue, retrySave, syncAttempts, updateStorageWarning
  };
}
