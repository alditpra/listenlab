import test from 'node:test';
import assert from 'node:assert/strict';
import {createDrafts} from '../src/lib/client/admin/drafts.js';

test('Draf per editor, pemulihan setelah muat ulang, file audio, pemisahan pemilik dan kunci lama',async t=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
  const records=new Map([['teacher/new',{draft:{title:'Lama'},tab:'demo',revision:1}]]);
  const db={
    close(){},
    transaction(){
      const tx={};
      function done(result) {
        queueMicrotask(()=>tx.oncomplete());
        return {result};
      }
      tx.objectStore=()=>({
        getAllKeys:()=>done([...records.keys()]),
        get:key=>done(structuredClone(records.get(key))),
        put:(record,key)=>{records.set(key,structuredClone(record));return done(key);},
        delete:key=>{records.delete(key);return done();}
      });
      return tx;
    }
  };
  const indexedDB={open(){
    const request={result:db};
    queueMicrotask(()=>request.onsuccess());
    return request;
  }};
  Object.defineProperty(globalThis,'indexedDB',{value:indexedDB,configurable:true});
  t.after(()=>{
    if(prior) Object.defineProperty(globalThis,'indexedDB',prior);
    else delete globalThis.indexedDB;
  });
  const drafts=createDrafts();
  await drafts.save('teacher',null,{draft:{title:'A'},file:new Blob(['audio']),tab:'upload'});
  drafts.reset();
  await drafts.save('teacher',null,{draft:{title:'B'}});
  await drafts.save('teacher',null,{draft:{title:'B terbaru'}});
  drafts.reset();
  await drafts.save('teacher','topic1',{draft:{title:'Topik 1'}});
  drafts.reset();
  await drafts.save('other',null,{draft:{title:'Pribadi'}});
  const reader=createDrafts();
  const recovered=await reader.list('teacher',null);
  assert.deepEqual(recovered.map(row=>row.draft.title).sort(),['A','B terbaru','Lama']);
  const chosen=recovered.find(r=>r.draft.title==='A');
  assert.equal(await chosen.file.text(),'audio');
  reader.select(chosen.key);
  await reader.clear();
  assert.deepEqual((await reader.list('teacher',null)).map(row=>row.draft.title).sort(),['B terbaru','Lama']);
  assert.equal((await reader.list('teacher','topic1'))[0].draft.title,'Topik 1');
  assert.equal((await reader.list('other',null))[0].draft.title,'Pribadi');
});
