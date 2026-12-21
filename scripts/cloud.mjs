import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {config,npmRun,wrangler,migrate} from './commands.mjs';

const [operation,value] = process.argv.slice(2);
const db = config.d1_databases[0], audio=config.r2_buckets[0];
const placeholder = '00000000-0000-0000-0000-000000000000';
const uuid = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
const save=(path,object)=>writeFileSync(path,JSON.stringify(object,null,2)+'\n',{mode:0o600});
function configured() {
  if (db.database_id===placeholder || !uuid.test(db.database_id)) {
    throw new Error('Jalankan npm run setup -- nama-proyek atau isi binding di wrangler.json dahulu.');
  }
}

// New projects only. A checkpoint prevents accidental recreation or secret rotation.
function setup(name) {
  if (!/^[a-z][a-z0-9-]{1,42}[a-z0-9]$/.test(name||'')) {
    throw new Error('Masukkan nama proyek unik, 3–44 karakter, dengan huruf kecil, angka, atau tanda hubung.');
  }
  const status='.listenlab/setup.json';
  const secretPath='.listenlab/production-secret.txt';
  const progress=existsSync(status)?JSON.parse(readFileSync(status,'utf8')):{name};
  if (progress.name!==name || (db.database_id!==placeholder && progress.uuid!==db.database_id)) {
    throw new Error('Folder ini sudah dikonfigurasi. Periksa wrangler.json sebelum meneruskan.');
  }
  mkdirSync('.listenlab',{recursive:true,mode:0o700});
  const checkpoint=()=>save(status,progress);
  if (!progress.project) {
    wrangler(['pages','project','create',name,'--production-branch','main']);
    progress.project=true;
    checkpoint();
  }
  if (!progress.bucket) {
    wrangler(['r2','bucket','create',name+'-audio','--update-config=false']);
    progress.bucket=true;
    checkpoint();
  }
  if (!progress.uuid) {
    const output=wrangler(['d1','create',name+'-db','--update-config=false'],{capture:true});
    console.log(output);
    const ids=[...new Set(output.match(new RegExp(uuid.source,'ig')))];
    if (ids.length!==1) throw new Error('Periksa UUID D1 di atas. Ikuti langkah konfigurasi manual di README.');
    progress.uuid=ids[0];
    checkpoint();
  }
  config.name=name;
  db.database_name=name+'-db';
  db.database_id=progress.uuid;
  audio.bucket_name=name+'-audio';
  save('wrangler.json',config);
  if (!progress.secret) {
    if (!existsSync(secretPath)) {
      writeFileSync(secretPath,randomBytes(48).toString('base64url')+'\n',{flag:'wx',mode:0o600});
    }
    const secret=readFileSync(secretPath,'utf8').trim();
    if (secret.length<32) throw new Error('Salinan AUTH_SECRET tidak lengkap.');
    wrangler(['pages','secret','put','AUTH_SECRET','--project-name',name],{input:secret+'\n'});
    progress.secret=true;
    checkpoint();
  }
  console.log('Konfigurasi selesai. Amankan salinan AUTH_SECRET di '+secretPath+'.');
  console.log('Jalankan npm run deploy untuk migrasi D1 dan penerbitan.');
}

function promote(email,remote) {
  if (remote) configured();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) {
    throw new Error('Masukkan email akun yang sudah berhasil Anda daftarkan.');
  }
  const quoted=email.toLowerCase().replaceAll("'","''");
  const sql="UPDATE users SET role='admin' WHERE email='"+quoted+"' RETURNING id,name,email,role";
  const raw=wrangler(['d1','execute','DB',remote?'--remote':'--local','--command',sql,'--json'],{capture:true});
  const row=JSON.parse(raw)[0]?.results?.[0];
  if (!row || row.role!=='admin') throw new Error('Akun belum ditemukan. Periksa alamat dan lingkungan yang dipilih.');
  console.log('Akses pengelola aktif untuk '+row.email+'. Muat ulang halaman.');
}

try {
  switch(operation) {
    case 'setup': setup(value); break;
    case 'admin': promote(value,true); break;
    case 'local-admin': promote(value,false); break;
    case 'migrate': configured(); migrate(true); break;
    case 'deploy':
      configured();
      npmRun('check');
      migrate(true);
      wrangler(['pages','deploy','build','--project-name',config.name,'--branch','main']);
      break;
    default: throw new Error('Pilih setup, deploy, migrate, admin, atau local-admin.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
