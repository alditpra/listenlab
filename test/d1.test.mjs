import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {recordedEnvironment as environment} from './local.mjs';

async function setup(t) {
  const db=environment();
  t.after(()=>db.sqlite.close());
  const admin=db.client();
  const result=await admin.request('/auth/register','POST',{
    name:'Pengelola',email:'pengelola@example.org',password:crypto.randomUUID()
  });
  assert.equal(result.status,200);
  db.sqlite.exec("UPDATE users SET role='admin'");
  async function request(path,method='GET',body,status=200) {
    const response=await admin.request('/admin/'+path,method,body);
    const data=await response.json();
    assert.equal(response.status,status,data.message);
    return data;
  }
  return {...db,admin,request};
}

test('Migrasi indeks dari v17.1 mempertahankan seluruh baris dan urutan materi',()=>{
  const db=new DatabaseSync(':memory:');
  const migrate=f=>db.exec(readFileSync(new URL('../migrations/'+f+'.sql',import.meta.url),'utf8'));
  try {
    migrate('0001_schema');
    migrate('0002_v17');
    db.exec("INSERT INTO users (id,name,email,credential,created_at) VALUES('u','Uji','uji@example.org','fixture','2026-01-01')");
    db.exec("INSERT INTO attempts VALUES ('u','a','t','Topik','US',1,3,3,1,'2026-01-01')");
    const read=()=>['users','attempts','topics','accents','categories','catalog'].map(table=>
      db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
    const before=read();
    migrate('0003_access_patterns');
    assert.deepEqual(read(),before);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
    const plan=sql=>db.prepare('EXPLAIN QUERY PLAN '+sql).all().map(row=>row.detail).join(' ');
    assert.match(plan("SELECT max(quiz_version) FROM attempts WHERE topic_id='t'"),/attempts_topic_version/);
    assert.match(plan("SELECT id FROM users WHERE role='admin' ORDER BY created_at DESC,id DESC LIMIT 20"),/users_role_recent/);
    assert.match(plan('SELECT id FROM attempts ORDER BY completed_at DESC LIMIT 10'),/attempts_recent/);
  } finally { db.close(); }
});

test('Edit satu topik menyentuh satu baris materi dan menjaga versi kuis serta revisi katalog',async t=>{
  const {request,sqlite,admin,env}=await setup(t);
  const base=await admin.get();
  const [item]=base.topics;
  item.title='Judul khusus';
  const payload={revision:base.revision,item};
  const sql=[];
  const prepare=env.DB.prepare;
  env.DB.prepare=query=>{sql.push(query);return prepare(query);};
  sqlite.exec(`CREATE TEMP TABLE touched(id TEXT);
    CREATE TEMP TRIGGER track AFTER UPDATE ON topics BEGIN INSERT INTO touched VALUES(NEW.id); END;`);
  const saved=await request('topics/'+item.id,'PUT',payload);
  assert.equal(saved.items.length,1);
  assert.equal(saved.items[0].quizVersion,item.quizVersion);
  assert.deepEqual(sqlite.prepare('SELECT id FROM touched').all().map(r=>r.id),[item.id]);
  assert.ok(!sql.some(s=>s.includes('FROM topics ORDER BY pos')));
  assert.ok(!sql.some(s=>s.includes('FROM attempts GROUP BY topic_id')));
  assert.ok(!sql.some(s=>s.endsWith('FROM recordings')));
  assert.equal(saved.revision,base.revision+1);
  const oldBody=JSON.stringify({revision:base.revision,topics:base.topics,accents:base.accents,categories:base.categories});
  const bytes=data=>Buffer.byteLength(JSON.stringify(data));
  assert.ok(bytes(payload)<Buffer.byteLength(oldBody)/5);
  t.diagnostic(`Fixture 30 topik, PUT lama ${Buffer.byteLength(oldBody)} byte, PUT topik ${bytes(payload)} byte.`);
  await request('topics/'+item.id,'PUT',payload,409);
  item.quiz[0].prompt='Question changed';
  const updated=await request('topics/'+item.id,'PUT',{...payload,revision:saved.revision});
  assert.equal(updated.items[0].quizVersion,item.quizVersion+1);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM touched').get().n,2);
});

test('Urutan tambah, salin, status massal, hapus dan pemulihan katalog konsisten',async t=>{
  const {request,admin}=await setup(t);
  const base=await admin.get(), [first,second]=base.topics;
  let revision=base.revision;
  async function write(path,method,body) {
    const change=await request(path,method,{...body,revision});
    assert.equal(change.revision,++revision);
    return change;
  }
  await write('topics','POST',{item:{...first,id:'added'}});
  await write('topics','POST',{item:{...second,id:'copy',status:'draft'},afterId:first.id});
  assert.deepEqual((await admin.get()).topics.slice(0,4).map(t=>t.id),['added',first.id,'copy',second.id]);
  const ids=[first.id,second.id];
  await request('topics','PATCH',{revision,ids:[...ids,'missing'],status:'draft'},409);
  assert.equal((await admin.get()).revision,revision);
  await write('topics','PATCH',{ids,status:'draft'});
  assert.equal((await admin.get()).topics.filter(t=>ids.includes(t.id)&&t.status==='draft').length,2);
  await write('topics','PATCH',{ids,status:'published'});
  await write('topics','PATCH',{ids:['copy','added'],remove:true});
  assert.deepEqual((await admin.get()).topics.map(t=>t.id),base.topics.map(t=>t.id));
  const restored=await write('catalog','PUT',base);
  assert.deepEqual(restored.topics.map(t=>t.id),base.topics.map(t=>t.id));
  assert.deepEqual((await admin.get()).topics,restored.topics);
});

test('Aksen dan kategori hanya berubah per item, termasuk referensi pada revisi draf',async t=>{
  const {request,admin}=await setup(t);
  const base=await admin.get();
  let revision=base.revision;
  for(const table of ['accents','categories']) {
    const item={...base[table][0],id:'custom',label:'Tambahan'};
    await request(table+'/'+base[table][0].id,'DELETE',{revision},422);
    const added=await request(table,'POST',{revision,item});
    assert.equal(added.items[0].label,item.label);
    revision=added.revision;
    const edited=await request(table+'/custom','PUT',{revision,item:{...item,label:'Perubahan'}});
    assert.equal(edited.items[0].label,'Perubahan');
    revision=edited.revision;
  }
  const [topic]=base.topics;
  const draft={...topic,status:'draft',accent:'custom',category:'custom'};
  revision=(await request('topics/'+topic.id,'PUT',{revision,item:{...topic,revision:draft}})).revision;
  for(const table of ['accents','categories']) await request(table+'/custom','DELETE',{revision},422);
  revision=(await request('topics/'+topic.id,'PUT',{revision,item:topic})).revision;
  for(const table of ['accents','categories']) revision=(await request(table+'/custom','DELETE',{revision})).revision;
  const result=await admin.get();
  assert.ok(!result.categories.some(c=>c.id==='custom'));
  assert.ok(!result.accents.some(a=>a.id==='custom'));
});

test('Direktori membatasi hasil, menangani waktu sama, memfilter seluruh data dan memisahkan profil pemilik',async t=>{
  const {sqlite,admin,request}=await setup(t);
  const add=sqlite.prepare("INSERT INTO users(id,name,email,credential,created_at) VALUES(?,?,?,'fixture','2099-01-01')");
  for(let i=1;i<=45;i++) add.run('u'+i,'Pelajar '+i,'u'+i+'@example.org');
  const initial=await admin.get();
  assert.equal(initial.summary.learners,45);
  assert.equal(initial.summary.admins,1);
  assert.equal(initial.currentUser.id,admin.uid);
  assert.equal(initial.users.length,20);
  assert.ok(!initial.users.some(u=>u.id===admin.uid));
  const seen=new Set();
  let page=initial;
  for(;;) {
    for(const user of page.users) {
      assert.ok(!seen.has(user.id));
      assert.ok(!('history' in user || 'progress' in user || 'credential' in user));
      seen.add(user.id);
    }
    if(!page.next) break;
    if(seen.size===20) add.run('zzz','Pelajar Baru','baru@example.org');
    page=await request('users?'+new URLSearchParams(page.next));
  }
  assert.equal(seen.size,46);
  assert.ok(seen.has(admin.uid));
  assert.ok(!seen.has('zzz'));
  const matched=await request('users?q=U12%40EXAMPLE.ORG&role=learner');
  assert.equal(matched.total,1);
  assert.equal(matched.users[0].id,'u12');
  const admins=await request('users?role=admin');
  assert.equal(admins.total,1);
  assert.equal(admins.users[0].id,admin.uid);
  await request('users?role=unknown','GET',undefined,400);
});

test('Statistik admin menggunakan 50 nilai terbaru, versi aktif, dan 10 aktivitas lintas halaman',async t=>{
  const {admin,request,sqlite}=await setup(t);
  const topic=(await admin.get()).topics[0];
  const insert=sqlite.prepare("INSERT INTO attempts VALUES(?,?,?,?,'US',?,?,?,?,?)");
  for(let i=0;i<60;i++) insert.run(admin.uid,'q'+i,topic.id,topic.title,topic.quizVersion,
    i<10?0:topic.quiz.length,topic.quiz.length,1,new Date(1735000000000+i*1000).toISOString());
  const snapshot=await admin.get();
  const stats=snapshot.users[0].stats;
  assert.equal(snapshot.summary.activity.length,10);
  assert.equal(snapshot.currentUser.history.length,50);
  assert.equal(stats.sessions,60);
  assert.equal(stats.avgPercent,100);
  assert.equal(stats.passed,1);
  assert.equal(stats.lastActivity,snapshot.currentUser.history[0].completedAt);
  topic.quiz[0].prompt='A new question';
  await request('topics/'+topic.id,'PUT',{item:topic,revision:snapshot.revision});
  const page=await request('users');
  assert.equal(page.users[0].stats.passed,0);
  assert.equal((await admin.get()).currentUser.history.length,50);
});

test('Dua penyimpanan bersamaan hanya menerima satu revisi dan membatalkan seluruh perubahan kedua',async t=>{
  const {env,request,admin,sqlite}=await setup(t);
  const base=await admin.get();
  const first=base.topics[0], other=base.topics[1];
  const original=env.DB.batch;
  // A concurrent update lands after validation, immediately before the batch.
  let calls=0;
  env.DB.batch=async statements=>{
    if(++calls===3) sqlite.exec('UPDATE catalog SET revision=revision+1');
    return original(statements);
  };
  await request('topics','PATCH',{revision:base.revision,ids:[first.id,other.id],status:'draft'},409);
  const saved=await admin.get();
  assert.equal(saved.revision,base.revision+1);
  assert.deepEqual(saved.topics,base.topics);
});

test('Penggunaan ulang ID topik tidak mengaktifkan nilai kuis lama',async t=>{
  const {admin,request}=await setup(t);
  const base=await admin.get(), item=base.topics[0];
  assert.deepEqual(await request('topics/'+item.id+'/activity'),{hasAttempts:false});
  const attempt={id:'attempt1',topicId:item.id,quizVersion:item.quizVersion,epoch:0,speed:1,
    answers:item.quiz.map(question=>question.answer)};
  assert.equal((await admin.request('/attempts','POST',attempt)).status,200);
  assert.deepEqual(await request('topics/'+item.id+'/activity'),{hasAttempts:true});
  const deleted=await request('topics/'+item.id,'DELETE',{revision:base.revision});
  const added=await request('topics','POST',{item,revision:deleted.revision});
  assert.equal(added.items[0].quizVersion,item.quizVersion+1);
  const data=await admin.get();
  assert.equal(data.currentUser.history.length,1);
  assert.equal(data.users[0].stats.passed,0);
});

test('Migrasi rekaman menjaga topik berfile, revisi dan nilai yang sudah ada',async t=>{
  const db=environment(), {sqlite}=db;
  t.after(()=>sqlite.close());
  const [kept,legacy]=sqlite.prepare("SELECT * FROM topics ORDER BY pos LIMIT 2").all();
  const revision={...JSON.parse(kept.body),title:'Revisi belum terbit',status:'draft'};
  const body=JSON.stringify({...JSON.parse(kept.body),revision});
  sqlite.prepare('UPDATE topics SET body=? WHERE id=?').run(body,kept.id);
  sqlite.prepare("UPDATE topics SET audio_id=NULL,body=json_set(body,'$.audioId','','$.audioUrl','https://example.org/legacy.mp3') WHERE id=?").run(legacy.id);
  sqlite.exec("INSERT INTO users (id,name,email,credential,created_at) VALUES('u','Uji','uji@example.org','fixture','2026-01-01')");
  sqlite.prepare("INSERT INTO attempts VALUES ('u','a',?,'Topik','US',1,3,3,1,'2026-01-01')").run(legacy.id);
  const attempts=()=>sqlite.prepare('SELECT * FROM attempts').all();
  const before=attempts();
  sqlite.exec(readFileSync(new URL('../migrations/0004_recordings_only.sql',import.meta.url),'utf8'));
  assert.deepEqual(attempts(),before);
  assert.deepEqual(sqlite.prepare('SELECT * FROM topics WHERE id=?').get(kept.id),Object.assign(kept,{body}));
  assert.equal(sqlite.prepare('SELECT status FROM topics WHERE id=?').get(legacy.id).status,'draft');
  const catalog=await db.client().get();
  assert.equal(catalog.topics.length,29);
  assert.equal(catalog.topics.find(t=>t.id===kept.id).revision,undefined);
  assert.equal(catalog.topics.find(t=>t.id===legacy.id),undefined);
});
