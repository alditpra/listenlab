import {stmt,one,requireThat,payload,isId,json} from './http.js';
import {topic,metadata,revisionGuard,commit,stale,catalogEntry,confirmRecordings} from './catalog.js';

// Keep validation identical for a single edit, bulk publication and a restore.
// Resolve only the metadata and recordings referenced by these rows.
async function validateTopics(db,items,old,bucket) {
  const versions=items.flatMap(t=>t.revision?[t,t.revision]:[t]);
  const keys=field=>JSON.stringify([...new Set(versions.map(t=>t[field]).filter(Boolean))]);
  const queries=[
    stmt(db,'SELECT id FROM accents WHERE id IN (SELECT value FROM json_each(?))',keys('accent')),
    stmt(db,'SELECT id FROM categories WHERE id IN (SELECT value FROM json_each(?))',keys('category')),
    stmt(db,'SELECT id,name,size,object_key FROM recordings WHERE id IN (SELECT value FROM json_each(?))',keys('audioId'))
  ];
  const added=items.find(t=>!old.has(t.id));
  if(added) queries.push(stmt(db,'SELECT max(quiz_version)+1 AS next FROM attempts WHERE topic_id=?',added.id));
  const [accents,categories,recordings,prior]=await db.batch(queries);
  const ctx={
    old,
    accents:new Set(accents.results.map(r=>r.id)),
    categories:new Set(categories.results.map(r=>r.id)),
    files:new Map(recordings.results.map(r=>[r.id,r])),
    previous:new Map(added?[[added.id,prior.results[0].next]]:[])
  };
  const validated=items.map(t=>topic(t,ctx));
  await confirmRecordings(bucket,validated,ctx);
  return validated;
}

async function allowRemoval(db,table,id) {
  const key=table==='accents'?'accent':'category';
  const row=await one(db,`SELECT
    EXISTS(SELECT 1 FROM ${table} WHERE id<>?) AS another,
    EXISTS(SELECT 1 FROM topics WHERE json_extract(body,'$.${key}')=?
      OR json_extract(body,'$.revision.${key}')=?) AS used`,id,id,id);
  requireThat(row.another && !row.used,422,'Item terakhir atau yang masih digunakan tidak bisa dihapus.');
}

async function insertPosition(db,table,afterId,batch) {
  const {size,lo,hi}=await one(db,`SELECT count(*) AS size,min(pos) AS lo,max(pos) AS hi FROM ${table}`);
  requireThat(size<1200,422,'Daftar sudah mencapai batas.');
  if(table!=='topics') return (hi??-1)+1;
  if(!afterId) return (lo??1)-1;
  requireThat(isId(afterId));
  const source=await one(db,'SELECT pos FROM topics WHERE id=?',afterId);
  requireThat(source,409,stale);
  const next=await one(db,'SELECT min(pos) AS pos FROM topics WHERE pos>?',source.pos);
  // Make space only when a duplicate cannot fit in an existing gap.
  if(next.pos===source.pos+1) batch.push(stmt(db,'UPDATE topics SET pos=pos+1024 WHERE pos>?',source.pos));
  if(next.pos===null) return source.pos+1024;
  const gap=next.pos===source.pos+1?1025:next.pos-source.pos;
  return source.pos+Math.floor(gap/2);
}

function store(db,table,item,pos) {
  const body=JSON.stringify(item);
  if(table!=='topics') return pos===undefined?
    stmt(db,`UPDATE ${table} SET body=? WHERE id=?`,body,item.id):
    stmt(db,`INSERT INTO ${table}(id,pos,body) VALUES(?,?,?)`,item.id,pos,body);
  const fields=[body,item.status,item.quizVersion,item.audioId||null,item.revision?.audioId||null];
  return pos===undefined?
    stmt(db,'UPDATE topics SET body=?,status=?,version=?,audio_id=?,revision_audio_id=? WHERE id=?',...fields,item.id):
    stmt(db,'INSERT INTO topics(id,pos,body,status,version,audio_id,revision_audio_id) VALUES(?,?,?,?,?,?,?)',item.id,pos,...fields);
}

export async function writeItems(req,db,user,table,id,bucket) {
  requireThat(['topics','accents','categories'].includes(table));
  const {revision,item,afterId,ids,status,remove}=await payload(req,1500000);
  const create=req.method==='POST';
  const bulk=req.method==='PATCH';
  const deleting=req.method==='DELETE' || (bulk && remove===true);
  if(bulk) {
    requireThat(table==='topics' && !id && Array.isArray(ids) && ids.length && ids.length<=1200 &&
      ids.every(isId) && new Set(ids).size===ids.length && (deleting || ['draft','published'].includes(status)));
  } else if(create) {
    requireThat(!id && isId(item?.id));
    id=item.id;
  } else {
    requireThat(isId(id) && (deleting || (req.method==='PUT' && item?.id===id)));
  }
  const targets=bulk?ids:[id];
  const keys=JSON.stringify(targets);
  const [meta,selected]=await db.batch([
    stmt(db,'SELECT revision FROM catalog WHERE id=1'),
    stmt(db,`SELECT id,body FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`,keys)
  ]);
  requireThat(meta.results[0].revision===revision,409,stale);
  requireThat(create?!selected.results.length:selected.results.length===targets.length,409,stale);
  const batch=[revisionGuard(db,user,revision)];
  let items=[];
  if(deleting) {
    if(table!=='topics') await allowRemoval(db,table,id);
    batch.push(stmt(db,`DELETE FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`,keys));
  } else {
    const old=new Map(selected.results.map(r=>[r.id,table==='topics'?catalogEntry(JSON.parse(r.body)):JSON.parse(r.body)]));
    if(bulk && status==='published') {
      requireThat(![...old.values()].some(t=>t.revision),422,'Periksa revisi sebelum menerbitkan.');
    }
    const now=Date.now();
    const input=bulk?[...old.values()].map(t=>({...t,status,updatedAt:now})):[item];
    items=table==='topics'?await validateTopics(db,input,old,bucket):[metadata(table,item)];
    const pos=create?await insertPosition(db,table,afterId,batch):undefined;
    if(bulk) {
      // Status edits do not change the quiz, its version or the recording references.
      // Bind a list of IDs once, including selections larger than a SQL parameter list.
      batch.push(stmt(db,
        "UPDATE topics SET status=?,body=json_set(body,'$.status',?,'$.updatedAt',?) "+
        'WHERE id IN (SELECT value FROM json_each(?))',status,status,now,keys));
      items=input.map(item=>catalogEntry(item));
    } else batch.push(store(db,table,items[0],pos));
  }
  await commit(db,batch);
  return json({revision:revision+1,items,removed:deleting?targets:[]});
}
