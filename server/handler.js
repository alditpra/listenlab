import {viewer,signIn,logout,accountAction} from './auth.js';
import {record} from './attempts.js';
import {directory,overview} from './directory.js';
import {writeItems} from './items.js';
import {bootstrap,writeCatalog,readCatalog} from './catalog.js';
import {stream,upload,removeUnused} from './audio.js';
import {RequestError,requireThat,payload,clean,json,stmt,one,rows} from './http.js';

export async function handle(req,env) {
  try {
    const db=env.DB;
    requireThat(db && env.AUDIO,503,'Binding DB atau AUDIO belum tersedia.');
    const url=new URL(req.url);
    const path=url.pathname.slice(4).replace(/\/$/,'');
    const method=req.method;
    const write=!['GET','HEAD'].includes(method);
    if(write) {
      requireThat(req.headers.get('Origin')===url.origin && req.headers.get('X-ListenLab')==='1',403,'Asal permintaan tidak valid.');
    }
    if (path==='/health' && method==='GET') {
      const [info]=await Promise.all([one(db,'SELECT revision FROM catalog WHERE id=1'),env.AUDIO.head('listenlab-health')]);
      requireThat(info,503,'Migrasi data belum selesai.');
      return json({database:true,audio:true,accounts:env.AUTH_SECRET?.length>=32});
    }
    if (method==='POST') {
      if(path==='/auth/register' || path==='/auth/login') return await signIn(req,env,path==='/auth/register');
      if(path==='/auth/logout') return await logout(req,db);
    }
    const user=await viewer(req,db);
    const media=/^\/audio\/([a-f0-9-]{36})$/.exec(path);
    if (path==='/bootstrap' && method==='GET') return await bootstrap(db,user);
    if(media && !write) return await stream(req,env,media[1],user);
    requireThat(user,401,'Sesi berakhir. Masuk kembali untuk melanjutkan.');
    if(write) requireThat(user.id===req.headers.get('X-ListenLab-User'),409,'Akun di tab ini berubah. Muat ulang halaman.');
    if(path==='/attempts' && method==='POST') return await record(req,db,user);
    if(path==='/profile' && method==='PATCH') {
      const name=clean((await payload(req)).name,80,2);
      await stmt(db,'UPDATE users SET name=? WHERE id=?',name,user.id).run();
      return json({name});
    }
    requireThat(user.role==='admin',403,'Tindakan ini hanya tersedia untuk pengelola.');
    const history=/^\/admin\/topics\/([\w-]+)\/activity$/.exec(path);
    if(method==='GET' && history) {
      const row=await one(db,'SELECT 1 FROM attempts WHERE topic_id=? LIMIT 1',history[1]);
      return json({hasAttempts:!!row});
    }
    if(method==='GET' && path==='/admin/users') return json(await directory(db,url.searchParams));
    if(method==='GET' && path==='/admin/overview') return json(await overview(db));
    if(method==='GET' && path==='/admin/catalog') return json(await readCatalog(db,true));
    const item=/^\/admin\/(topics|accents|categories)(?:\/([\w-]+))?$/.exec(path);
    if(item && write) return await writeItems(req,db,user,item[1],item[2],env.AUDIO);
    if(path==='/admin/catalog' && method==='PUT') return await writeCatalog(req,db,user,env.AUDIO);
    if(path==='/admin/recordings' && method==='GET') return json({files:await rows(db,'SELECT id,name,size FROM recordings')});
    if(path==='/audio' && method==='POST') return await upload(req,env);
    if(media && method==='DELETE') return await removeUnused(env,media[1]);
    const op=/^\/admin\/users\/([\w-]+)\/(role|delete|reset)$/.exec(path);
    if(op && method==='POST') return await accountAction(req,db,op[1],op[2]);
    return json({message:'Rute tidak tersedia.'},404);
  } catch(err) {
    if (err instanceof RequestError) return json({message:err.message},err.status);
    console.error('ListenLab API:',req.method,new URL(req.url).pathname,err.name);
    return json({message:'Layanan belum bisa diakses. Periksa koneksi dan coba lagi.'},503);
  }
}
