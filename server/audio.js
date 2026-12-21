import {json,one,stmt,requireThat,bytes,RequestError} from './http.js';

const max=5*1024*1024;
function detect(b) {
  const mark=(offset,s)=>Array.from(s).every((c,i)=>b[offset+i]===c.charCodeAt(0));
  if(b.length<16) return null;
  if(mark(0,'RIFF') && mark(8,'WAVE')) return 'audio/wav';
  if(mark(0,'OggS')) return 'audio/ogg';
  if(mark(4,'ftyp')) return 'audio/mp4';
  if(b[0]===255 && (b[1]&246)===240) return 'audio/aac';
  if(mark(0,'ID3') || (b[0]===255 && (b[1]&224)===224)) return 'audio/mpeg';
  return null;
}
export async function upload(req,{DB,AUDIO}) {
  const data=await bytes(req,max);
  const mime=detect(data);
  let name;
  try {name=decodeURIComponent(req.headers.get('X-Audio-Name')||'');} catch {}
  requireThat(name && name.length<=250 && !/[\\/\x00-\x1f]/.test(name) &&
    /\.(mp3|aac|m4a|wav|ogg)$/i.test(name) && mime,415,'Pilih rekaman MP3, WAV, OGG, AAC, atau M4A yang valid.');
  const id=crypto.randomUUID();
  const key='recordings/'+id;
  await AUDIO.put(key,data,{httpMetadata:{contentType:mime}});
  try {
    await stmt(DB,'INSERT INTO recordings VALUES(?,?,?,?,?,?)',id,key,name,mime,data.byteLength,Date.now()).run();
  } catch (e) { await AUDIO.delete(key); throw e; }
  return json({id,name,size:data.length,mime},201);
}
function getRange(header,size) {
  const m=/^bytes=(\d*)-(\d*)$/.exec(header);
  if(!m || (!m[1]&&!m[2])) return null;
  const offset=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
  const end=m[1] && m[2]?Math.min(size-1,Number(m[2])):size-1;
  if(offset<0||offset>=size||end<offset) return null;
  return {offset,length:end-offset+1};
}
export async function stream(req,{DB,AUDIO},id,user) {
  const file=await one(DB,`SELECT * FROM recordings WHERE id=? AND
    (?=1 OR EXISTS(SELECT 1 FROM topics WHERE audio_id=recordings.id AND status='published'))`,id,user?.role==='admin'?1:0);
  requireThat(file,404,'Rekaman tidak ditemukan.');
  const headers=new Headers({'Content-Type':file.mime,'Accept-Ranges':'bytes',
    'Content-Length':String(file.size),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
    'Cross-Origin-Resource-Policy':'same-origin'});
  const head=req.method==='HEAD',partial=!head && req.headers.has('Range');
  let range;
  if(partial) {
    range=getRange(req.headers.get('Range'),file.size);
    if(!range) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+file.size}});
    headers.set('Content-Range',`bytes ${range.offset}-${range.offset+range.length-1}/${file.size}`);
    headers.set('Content-Length',String(range.length));
  }
  const obj=head?await AUDIO.head(file.object_key):await AUDIO.get(file.object_key,range?{range}:{});
  requireThat(obj,404,'File rekaman tidak tersedia.');
  if(obj.httpEtag) headers.set('ETag',obj.httpEtag);
  return new Response(head?null:obj.body,{status:partial?206:200,headers});
}
export async function removeUnused({DB,AUDIO},id) {
  const file=await one(DB,`DELETE FROM recordings WHERE id=? AND NOT EXISTS
    (SELECT 1 FROM topics WHERE audio_id=? OR revision_audio_id=?) RETURNING *`,id,id,id);
  if(!file) return json({removed:false});
  try {await AUDIO.delete(file.object_key);}
  catch {
    await stmt(DB,'INSERT OR IGNORE INTO recordings VALUES(?,?,?,?,?,?)',file.id,file.object_key,file.name,file.mime,file.size,file.created_at).run();
    throw new RequestError(503,'Penghapusan rekaman tertunda.');
  }
  return json({removed:true});
}

