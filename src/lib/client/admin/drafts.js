import {draftStore} from '../api.js';

// Give each editor session a distinct slot. Declining recovery leaves every
// previous slot intact. Existing v17.1 slots remain available for recovery.
export function createDrafts() {
  let active=null;
  const recent=new Set();
  const root=(user,topic)=>user+'/'+(topic||'new');
  return {
    reset() { active=null; },
    select(key) { active=key; },
    async list(user,topic) {
      const base=root(user,topic);
      const keys=await draftStore(base,'getAllKeys').catch(()=>[...recent]);
      const slots=new Set([base,...keys.filter(key=>key.startsWith(base+'/'))]);
      const entries=await Promise.all([...slots].map(async key=>{
        const record=await draftStore(key);
        return record && {key,...record};
      }));
      return entries.filter(Boolean).sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
    },
    async save(user,topic,record) {
      const key=active || root(user,topic)+'/'+crypto.randomUUID();
      await draftStore(key,'put',{...record,savedAt:Date.now()});
      recent.add(key);
      active=key;
    },
    async clear() {
      const key=active;
      active=null;
      if(!key) return;
      await draftStore(key,'delete');
      recent.delete(key);
    }
  };
}
