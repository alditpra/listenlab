export class RequestError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
export function requireThat(condition, status=400, message='Data tidak valid.') {
  if (!condition) throw new RequestError(status,message);
}
export function json(data, status=200, extra={}) {
  return Response.json(data, {status,headers:{
    'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff',...extra
  }});
}
export async function bytes(req, max) {
  requireThat(Number(req.headers.get('Content-Length')||0)<=max,413,'Ukuran data melebihi batas.');
  const stream=req.body?.getReader();
  requireThat(stream,400,'Isi permintaan kosong.');
  let size=0; const chunks=[];
  while (true) {
    const {done,value}=await stream.read();
    if (done) break;
    size+=value.byteLength;
    if (size>max) {
      await stream.cancel();
      throw new RequestError(413,'Ukuran data melebihi batas.');
    }
    chunks.push(value);
  }
  const result=new Uint8Array(size);
  let offset=0;
  for (const chunk of chunks) { result.set(chunk,offset); offset+=chunk.length; }
  return result;
}
export async function payload(req, limit=16384) {
  requireThat(req.headers.get('Content-Type')?.split(';')[0]==='application/json',415);
  const body=await bytes(req,limit);
  let data;
  try { data=JSON.parse(new TextDecoder().decode(body)); } catch {}
  requireThat(data && typeof data==='object' && !Array.isArray(data),400,'Format JSON tidak valid.');
  return data;
}
export function clean(value, limit, min=0) {
  requireThat(typeof value==='string' && value.trim().length>=min && value.length<=limit,422,'Periksa panjang isian.');
  return value.trim();
}
export const isId = s=>typeof s==='string' && /^[\w-]{1,120}$/.test(s) && !Object.hasOwn(Object.prototype,s);
export const stmt = (db,sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
export const rows = async (db,sql,...args)=>(await stmt(db,sql,...args).all()).results;
export const one = (db,sql,...args)=>stmt(db,sql,...args).first();

