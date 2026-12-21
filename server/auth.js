import {timingSafeEqual} from 'node:crypto';
import {clean,one,stmt,requireThat,json,RequestError,payload} from './http.js';

const enc=new TextEncoder();
const lifetime=60*60*24*14;
const hex=buf=>Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,'0')).join('');
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const digest=async text=>hex(await crypto.subtle.digest('SHA-256',enc.encode(text)));
const secure=req=>new URL(req.url).protocol==='https:';
const cookieName=req=>secure(req)?'__Host-listenlab':'listenlab_local';
const cookie=(req,value)=>({
  'Set-Cookie':cookieName(req)+'='+value+'; Path=/; Max-Age='+(value?lifetime:0)+'; HttpOnly; SameSite=Lax'+(secure(req)?'; Secure':'')
});
async function sessionKey(req) {
  const prefix=cookieName(req)+'=';
  const value=(req.headers.get('cookie')||'').split(';').map(k=>k.trim()).find(s=>s.startsWith(prefix))?.slice(prefix.length);
  return value && /^[a-f\d]{64}$/.test(value)?digest(value):null;
}
export const publicFields='id,name,email,role,created_at AS createdAt,reset_epoch AS epoch';
export async function viewer(req,db) {
  const key=await sessionKey(req);
  if(!key) return null;
  return one(db,`SELECT ${publicFields} FROM users WHERE id=(SELECT user_id FROM sessions WHERE token_hash=? AND expires>?)`,key,Date.now());
}
async function derive(password,pepper,salt) {
  const mac=await crypto.subtle.importKey('raw',enc.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const input=await crypto.subtle.sign('HMAC',mac,enc.encode(password));
  const key=await crypto.subtle.importKey('raw',input,'PBKDF2',false,['deriveBits']);
  const result=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256);
  return 'v1$'+salt+'$'+hex(result);
}
async function throttle(req,db,email) {
  const now=Date.now(), window=Math.floor(now/600000);
  const ip=req.headers.get('CF-Connecting-IP')||'local';
  const keys=await Promise.all([digest(window+':ip:'+ip),digest(window+':pair:'+ip+':'+email)]);
  const hits=await db.batch([
    ...keys.map(k=>stmt(db,'INSERT INTO auth_limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',k,now+600000)),
    stmt(db,'DELETE FROM auth_limits WHERE expires<?',now),
    stmt(db,'DELETE FROM sessions WHERE expires<=?',now)
  ]);
  requireThat(hits[0].results[0].hits<=80 && hits[1].results[0].hits<=12,429,'Terlalu banyak percobaan. Coba lagi dalam 10 menit.');
}
export async function signIn(req,env,register) {
  const db=env.DB;
  requireThat(env.AUTH_SECRET?.length>=32,503,'Konfigurasi layanan akun belum lengkap.');
  const data=await payload(req);
  const email=clean(data.email,254,3).toLowerCase();
  const password=data.password;
  requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),422,'Periksa alamat email.');
  requireThat(typeof password==='string' && password.length>=10 && password.length<=128,422,'Gunakan kata sandi 10 hingga 128 karakter.');
  await throttle(req,db,email);
  let uid;
  if (register) {
    const name=clean(data.name,80,2);
    uid=crypto.randomUUID();
    const credential=await derive(password,env.AUTH_SECRET,random(16));
    const insert=await stmt(db,'INSERT OR IGNORE INTO users(id,name,email,credential,created_at) VALUES(?,?,?,?,?)',uid,name,email,credential,new Date().toISOString()).run();
    requireThat(insert.meta.changes===1,409,'Email ini sudah terdaftar. Silakan masuk.');
  } else {
    const row=await one(db,'SELECT id,credential FROM users WHERE email=?',email);
    const derived=await derive(password,env.AUTH_SECRET,row?.credential.split('$')[1]||random(16));
    requireThat(row && timingSafeEqual(enc.encode(row.credential),enc.encode(derived)),401,'Email atau kata sandi belum cocok.');
    uid=row.id;
  }
  const token=random(32);
  const old=await sessionKey(req);
  await db.batch([
    stmt(db,'DELETE FROM sessions WHERE token_hash=?',old),
    stmt(db,'INSERT INTO sessions VALUES(?,?,?)',await digest(token),uid,Date.now()+lifetime*1000)
  ]);
  return json({id:uid},200,cookie(req,token));
}
export async function logout(req,db) {
  const key=await sessionKey(req);
  if(key) await stmt(db,'DELETE FROM sessions WHERE token_hash=?',key).run();
  return json({ok:true},200,cookie(req,''));
}
export async function accountAction(req,db,id,action) {
  if(action==='reset') {
    const [r]=await db.batch([stmt(db,'UPDATE users SET reset_epoch=reset_epoch+1 WHERE id=?',id),stmt(db,'DELETE FROM attempts WHERE user_id=?',id)]);
    requireThat(r.meta.changes,404,'Pengguna tidak ditemukan.');
  } else {
    const keepOne="(role!='admin' OR (SELECT count(*) FROM users WHERE role='admin')>1)";
    const target=action==='role'?(await payload(req)).role:null;
    let op;
    if(action==='role' && ['admin','learner'].includes(target)) {
      op=stmt(db,`UPDATE users SET role=? WHERE id=? AND (?='admin' OR ${keepOne})`,target,id,target);
    } else if(action==='delete') op=stmt(db,'DELETE FROM users WHERE id=? AND '+keepOne,id);
    else throw new RequestError(400,'Tindakan tidak dapat diproses.');
    const r=await op.run();
    requireThat(r.meta.changes,409,'Pengelola terakhir harus tetap aktif. Periksa lagi daftar pengguna.');
  }
  return json({ok:true});
}

