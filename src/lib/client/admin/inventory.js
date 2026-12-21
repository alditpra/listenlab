import { commitChange, mergeRows, mutation } from './catalog-write.js';
import { audioPath, normalizeAccents, normalizeCategories, normalizeStoredTopic, recordingTopics } from '../shared/model.js';

export function createInventory(lab) {
  const { call, render, state } = lab;
  const saveRecording = async file => (await call('/audio', 'POST', file)).id;
  let catalogSnapshot, writing=null, catalogError='';

  function acceptDelta(table,delta,options,fresh) {
    const base=fresh || catalogSnapshot;
    const order={...options,prepend:table==='topics'};
    const rows=mergeRows(base[table],delta,order);
    if(fresh) {
      applyCatalog({...fresh,[table]:rows,revision:delta.revision});
      return;
    }
    catalogSnapshot={...base,[table]:rows,revision:delta.revision};
    const items=structuredClone(delta.items);
    if(table==='topics') {
      const topics=items.map(normalizeStoredTopic);
      for(const t of recordingTopics(topics)) if(t.audioId) t.audioUrl=audioPath(t.audioId);
      state.topics=mergeRows(state.topics,{...delta,items:topics},order);
    } else {
      state[table]=table==='accents'?normalizeAccents(structuredClone(rows)):normalizeCategories(structuredClone(rows));
    }
  }

  function applyDeferredCatalog() {
    const pending=state.deferredCatalog;
    if(!pending) return;
    state.deferredCatalog=null;
    if(pending.currentUserId===state.currentUserId && pending.revision>=catalogSnapshot.revision) applyCatalog(pending);
  }

  function applyCatalog(data) {
    catalogSnapshot = structuredClone({topics:data.topics, accents:data.accents,
      categories:data.categories, revision:data.revision});
    const src = structuredClone(catalogSnapshot);
    state.accents = normalizeAccents(src.accents);
    state.categories = normalizeCategories(src.categories);
    state.topics = src.topics.map(normalizeStoredTopic);
    for (const item of recordingTopics(state.topics)) {
      if (item.audioId) item.audioUrl = audioPath(item.audioId);
    }
  }

  async function bootstrap() {
    const data = await call('/bootstrap');
    applyCatalog(data);
    state.deferredCatalog=null;
    state.summary=data.summary || null;
    lab.directory.resetDirectory(data);
    lab.session.activateUserData(data.currentUser || data.users.find(u=>u.id===data.currentUserId));
    if (state.view === 'admin' && !lab.session.isAdminUser()) state.view = 'home';
  }

  async function saveCatalog(table,target,options={}) {
    if (writing || !lab.session.isAdminUser()) return false;
    const app = document.getElementById('app');
    let finish;
    writing=new Promise(resolve=>{finish=resolve;});
    catalogError = '';
    app.inert = true;
    lab.editor.updateEditorStatus();
    try {
      if (lab.network.disconnected()) throw new Error('Koneksi terputus. Sambungkan kembali sebelum menyimpan.');
      if(table) {
        const change=mutation(catalogSnapshot,state,table,target,options);
        const {delta,fresh}=await commitChange(call,catalogSnapshot,table,change);
        acceptDelta(table,delta,options,fresh);
      } else {
        // Full replacement is reserved for a confirmed import or reset.
        const {topics,accents,categories}=state;
        applyCatalog(await call('/admin/catalog','PUT',{topics,accents,categories,revision:catalogSnapshot.revision}));
      }
      return true;
    } catch (err) {
      applyCatalog(err.fresh || catalogSnapshot);
      catalogError=err.message;
      if(err.conflictingId && state.adminTopicDraft?.id===err.conflictingId) {
        state.editorConflict=true;
        catalogError='Topik ini telah diubah pengelola lain. Simpan lagi untuk membuat salinan draf.';
      }
      render();
      lab.ui.showToast(catalogError);
      return false;
    } finally {
      app.inert = lab.ui.isAnyModalOpen();
      writing=null;
      finish();
      lab.editor.updateEditorStatus();
    }
  }

  function releaseRecording(old) {
    const unused = new Set();
    for (const t of [old, old?.revision]) {
      if (t?.audioUrl?.startsWith('blob:')) URL.revokeObjectURL(t.audioUrl);
      if (t?.audioId) unused.add(t.audioId);
    }
    if (unused.size) {
      for (const t of recordingTopics(state.topics)) unused.delete(t.audioId);
    }
    // The API checks D1 references again, including unpublished revisions.
    // Keep a failed cleanup separate from a successful catalog commit.
    return Promise.allSettled([...unused].map(id => call('/audio/' + id, 'DELETE')));
  }

  async function retryLocalAudio() {
    try { await bootstrap(); render(); }
    catch (error) { lab.ui.showToast(error.message); }
  }

  return {
    applyCatalog, applyDeferredCatalog, bootstrap, releaseRecording, retryLocalAudio, saveCatalog,
    saveRecording, get catalogError() { return catalogError; },
    get catalogSnapshot() { return catalogSnapshot; }, get writing() { return writing; }
  };
}
