import {isId,clean,stmt,payload,requireThat,json,RequestError} from './http.js';
import {directory,overview} from './directory.js';
import {profiles} from './attempts.js';

const unpack=rows=>rows.map(r=>JSON.parse(r.body));
const signature=t=>JSON.stringify(t.quiz.map(q=>[q.type,q.prompt,q.options,q.answer]));
const validList=(xs,max)=>Array.isArray(xs) && xs.length<=max;
const stamp=x=>Number.isSafeInteger(x) && x>0?x:null;
function distinct(list,min=0) {
  requireThat(validList(list,1200) && list.length>=min && list.every(x=>isId(x?.id)) &&
    new Set(list.map(x=>x.id)).size===list.length,422,'Daftar kosong, terlalu besar, atau memiliki ID ganda.');
}
export function topic(t,ctx,revision=false) {
  requireThat(t && isId(t.id) && ctx.accents.has(t.accent) && ctx.categories.has(t.category) &&
    ['Dasar','Menengah','Mahir'].includes(t.level),422,'Periksa ID, aksen, kategori, dan tingkat topik.');
  const live=!revision && t.status==='published';
  requireThat(['draft','published'].includes(t.status) && validList(t.vocab,150) && validList(t.quiz,150),
    422,'Isi materi tidak valid atau melebihi batas.');
  const audioId=t.audioId || '';
  const file=audioId ? ctx.files.get(audioId) : null;
  requireThat(!audioId || file,422,'File rekaman tidak tersedia. Unggah ulang sebelum menyimpan.');
  requireThat(!t.audioUrl || (file && t.audioUrl==='/api/audio/'+encodeURIComponent(audioId)),
    422,'Pilih file audio dari perangkat untuk mengisi rekaman.');
  requireThat(!live || !!file,422,'Unggah rekaman sebelum menerbitkan topik.');
  requireThat(!live || (t.quiz.length && !t.untitled),422,'Judul dan soal harus lengkap sebelum terbit.');
  const duration=Number(t.durationSec);
  requireThat(!file || (Number.isFinite(duration) && duration>0 && duration<=86400),422,'Durasi rekaman tidak terbaca.');
  const quiz=t.quiz.map(q=>{
    requireThat(q && ['benar_salah','tebak_kata','paham_inti'].includes(q.type) &&
      Array.isArray(q.options) && q.options.length===(q.type==='benar_salah'?2:3) &&
      Number.isInteger(q.answer) && q.answer>=0 && q.answer<q.options.length,422,'Kunci jawaban tidak valid.');
    const options=q.options.map(a=>clean(a,1200,+live));
    requireThat(!live || new Set(options.map(o=>o.toLowerCase())).size===options.length,422,'Pilihan jawaban harus berbeda.');
    const tags={};
    if(q.focus!=null && q.type==='paham_inti'){
      requireThat(['inti','angka','ungkapan','detail','alasan','maksud'].includes(q.focus),422,'Fokus soal tidak dikenal.');
      tags.focus=q.focus;
    }
    return {...tags,type:q.type,prompt:clean(q.prompt,3000,+live),options,answer:q.answer};
  });
  const vocab=t.vocab.map(v=>({word:clean(v.word,250,+live),meaning:clean(v.meaning,900,+live)}));
  const old=ctx.old.get(t.id);
  const version=old ? old.quizVersion+Number(signature(old)!==signature({quiz})) : Math.max(1,ctx.previous.get(t.id)||1);
  const result={
    id:t.id,title:clean(t.title,240,1),accent:t.accent,level:t.level,category:t.category,status:live?'published':'draft',
    untitled:!live && !!t.untitled,durationSec:file?duration:0,
    audioId,audioUrl:'',audioSource:'upload',
    audioName:file?.name||'',audioSize:file?.size||0,
    audioMissing:!file && !!t.audioMissing,audioPending:!file && !t.audioMissing,
    quizVersion:version,quiz,vocab,createdAt:stamp(t.createdAt),updatedAt:stamp(t.updatedAt)
  };
  if(!revision && t.revision) result.revision=topic({...t.revision,id:t.id},ctx,true);
  return result;
}

// Hide obsolete fields in old databases without rewriting the original lesson text.
export function catalogEntry(raw, admin=true) {
  const {demoSegments,draftUrl,externalAudioUrl,audioChoice,revision,...t}=raw;
  t.quiz=t.quiz.map(({clip,segment,insight,...question})=>question);
  t.audioUrl='';
  t.audioSource='upload';
  if (!t.audioId) Object.assign(t,{
    status:'draft', audioId:'',audioName:'',audioSize:0,durationSec:0,
    audioMissing:!!t.audioMissing,audioPending:!t.audioMissing
  });
  if(admin && revision) t.revision=catalogEntry(revision);
  return t;
}

export async function readCatalog(db,admin,positions=null) {
  const fields=positions?'id,pos,body':'body';
  const [meta,accents,categories,topics]=await db.batch([
    db.prepare('SELECT revision FROM catalog WHERE id=1'),
    db.prepare('SELECT '+fields+' FROM accents ORDER BY pos'),
    db.prepare('SELECT '+fields+' FROM categories ORDER BY pos'),
    db.prepare("SELECT "+fields+" FROM topics "+(admin?'':"WHERE status='published' AND audio_id IS NOT NULL ")+'ORDER BY pos')
  ]);
  if(positions) {
    for(const [table,query] of Object.entries({accents,categories,topics})) {
      positions[table]=new Map(query.results.map(row=>[row.id,row.pos]));
    }
  }
  const list=unpack(topics.results).map(t=>catalogEntry(t,admin));
  return {revision:meta.results[0].revision,accents:unpack(accents.results),categories:unpack(categories.results),topics:list};
}
export async function bootstrap(db,user) {
  const admin=user?.role==='admin';
  const [catalog,users,page,summary]=await Promise.all([
    readCatalog(db,admin),profiles(db,user),admin?directory(db):null,admin?overview(db):null
  ]);
  if(!admin) return json({...catalog,currentUserId:user?.id||null,users});
  return json({...catalog,currentUserId:user.id,currentUser:users[0],...page,summary});
}

export function metadata(table,item) {
  const id=item.id;
  requireThat(isId(id),422,'ID tidak valid.');
  if(table==='accents') return {
    id,label:clean(item.label,75,1),code:clean(item.code,8,1),
    colorId:clean(item.colorId,32,1),lang:clean(item.lang||'en-US',32,1)
  };
  const icon=clean(item.icon||'globe',48,1);
  requireThat(/^[a-z0-9-]+$/.test(icon),422,'Ikon kategori tidak valid.');
  return {id,label:clean(item.label,100,1),icon};
}

export const stale='Materi di server sudah berubah. Muat ulang katalog sebelum menyimpan lagi.';
export function revisionGuard(db,user,revision) {
  return stmt(db,`UPDATE catalog SET revision=CASE WHEN revision=? AND EXISTS(
    SELECT 1 FROM users WHERE id=? AND role='admin') THEN revision+1 ELSE -1 END WHERE id=1`,revision,user.id);
}
export async function commit(db,batch) {
  try {await db.batch(batch);}
  catch(e) {
    if (/stale_catalog|CHECK constraint/i.test(String(e))) throw new RequestError(409,stale);
    throw e;
  }
}

// Verify the object behind a recording before it becomes available to learners.
// Never fetch every audio object during a catalog read or an unrelated edit.
export async function confirmRecordings(bucket,items,ctx) {
  const keys=new Set();
  for(const item of items) {
    const old=ctx.old.get(item.id);
    if(item.status==='published' && (old?.status!=='published' || old.audioId!==item.audioId))
      keys.add(ctx.files.get(item.audioId).object_key);
  }
  const list=[...keys];
  for(let i=0;i<list.length;i+=5) {
    const files=await Promise.all(list.slice(i,i+5).map(key=>bucket.head(key)));
    requireThat(files.every(file=>file?.size>0),422,'File rekaman tidak ditemukan. Unggah ulang sebelum menerbitkan.');
  }
}

// D1 executes a batch transactionally. A stale write violates the named CHECK
// before any inventory changes. Only changed rows are sent to D1.
export async function writeCatalog(req,db,user,bucket) {
  const data=await payload(req,1500000);
  const positions={};
  const before=await readCatalog(db,true,positions);
  requireThat(data.revision===before.revision,409,stale);
  distinct(data.accents,1);distinct(data.categories,1);distinct(data.topics);
  const accents=data.accents.map(a=>metadata('accents',a));
  const categories=data.categories.map(c=>metadata('categories',c));
  const old=new Map(before.topics.map(t=>[t.id,t]));
  const added=data.topics.filter(t=>!old.has(t.id)).map(t=>t.id);
  const recordings=[...new Set(data.topics.flatMap(t=>[t.audioId,t.revision?.audioId]).filter(Boolean))];
  const [files,previous]=await db.batch([
    stmt(db,'SELECT id,name,size,object_key FROM recordings WHERE id IN (SELECT value FROM json_each(?))',JSON.stringify(recordings)),
    stmt(db,'SELECT topic_id,MAX(quiz_version)+1 AS next FROM attempts WHERE topic_id IN (SELECT value FROM json_each(?)) GROUP BY topic_id',JSON.stringify(added))
  ]);
  const ctx={
    accents:new Set(accents.map(a=>a.id)),categories:new Set(categories.map(c=>c.id)),
    files:new Map(files.results.map(f=>[f.id,f])),
    old,
    previous:new Map(previous.results.map(v=>[v.topic_id,v.next]))
  };
  const topics=data.topics.map(t=>{
    const old=ctx.old.get(t.id);
    const validated=topic(t,ctx);
    // Preserve the canonical representation of unchanged seed rows on restore.
    return old && JSON.stringify(old)===JSON.stringify(t) ? old : validated;
  });
  await confirmRecordings(bucket,topics,ctx);
  const batch=[revisionGuard(db,user,before.revision)];
  // Sparse positions can result from individual inserts and deletes.
  for (const [table,items] of Object.entries({accents,categories,topics})) {
    const keep=new Set(items.map(x=>x.id));
    const pos=positions[table];
    const existing=new Map(before[table].map(it=>[it.id,[pos.get(it.id),JSON.stringify(it)]]));
    for (const key of existing.keys()) if (!keep.has(key)) batch.push(stmt(db,`DELETE FROM ${table} WHERE id=?`,key));
    items.forEach((t,i)=>{
      const value=JSON.stringify(t), prev=existing.get(t.id);
      if (prev && prev[0]===i && prev[1]===value) return;
      batch.push(table==='topics'?
        stmt(db,'INSERT OR REPLACE INTO topics(id,pos,body,status,version,audio_id,revision_audio_id) VALUES (?,?,?,?,?,?,?)',
          t.id,i,value,t.status,t.quizVersion,t.audioId||null,t.revision?.audioId||null):
        stmt(db,`INSERT OR REPLACE INTO ${table}(id,pos,body) VALUES(?,?,?)`,t.id,i,value));
    });
  }
  await commit(db,batch);
  return json({revision:before.revision+1,accents,categories,topics});
}

