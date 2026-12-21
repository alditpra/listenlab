import { wave, recordedSeed } from './recording-fixture.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handle} from '../server/handler.js';

export function environment() {
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec("PRAGMA foreign_keys=ON");
  const dir=new URL('../migrations/',import.meta.url);
  for (const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()) sqlite.exec(readFileSync(new URL(f,dir),'utf8'));
  function query(sql,args=[]) {
    const stmt=sqlite.prepare(sql);
    return {
      bind:(...args)=>query(sql,args),
      first:async()=>stmt.get(...args)||null,
      all:async()=>({results:stmt.all(...args)}),
      run:async()=>({results:[],meta:stmt.run(...args)}),
      execute:()=>stmt.columns().length?{results:stmt.all(...args)}:{meta:stmt.run(...args),results:[]}
    };
  }
  const objects=new Map();
  const env={
    DB:{prepare:query,async batch(stmts) {
      sqlite.exec('BEGIN');
      try {const out=stmts.map(s=>s.execute());sqlite.exec('COMMIT');return out;}
      catch(e) {sqlite.exec('ROLLBACK');throw e;}
    }},
    AUDIO:{
      async head(k){return objects.has(k)?{size:objects.get(k).length,httpEtag:'"recording"'}:null;},
      async put(k,b){objects.set(k,b);},
      async get(k,{range}={}){const b=objects.get(k);if(!b)return null;return {body:range?b.slice(range.offset,range.offset+range.length):b};},
      async delete(k){objects.delete(k);}
    },
    AUTH_SECRET:crypto.randomUUID()
  };
  function client(){
    const c={uid:'',cookie:'',async request(path,method='GET',body,headers={}) {
      const req=new Request(new URL('/api'+path,'https://listen.test'),{method,
        headers:{Origin:'https://listen.test','X-ListenLab':'1','X-ListenLab-User':c.uid,
        Cookie:c.cookie,'Content-Type':'application/json',...headers},
        body:body instanceof Uint8Array?body:JSON.stringify(body)});
      const res=await handle(req,env);
      if(res.headers.has('set-cookie')) c.cookie=res.headers.get('set-cookie').split(';')[0];
      if(res.ok && path.startsWith('/auth/')) c.uid=(await res.clone().json()).id||'';
      return res;
    },async get(){return (await c.request('/bootstrap')).json()}};
    return c;
  }
  return {client,sqlite,objects,env};
}

export function recordedEnvironment() {
  const result=environment(), {sqlite,objects}=result, bytes=wave();
  sqlite.prepare("INSERT INTO recordings VALUES(?,?,?,?,?,?)").run(
    'c8390249-e4fd-4417-aed2-4e909f5b805c','recordings/c8390249-e4fd-4417-aed2-4e909f5b805c','latihan.wav','audio/wav',bytes.length,Date.now());
  objects.set('recordings/c8390249-e4fd-4417-aed2-4e909f5b805c',new Uint8Array(bytes));
  const rows=sqlite.prepare("SELECT body FROM topics ORDER BY pos").all();
  const topics=rows.map(({body})=>JSON.parse(body));
  const update=sqlite.prepare("UPDATE topics SET body=?,audio_id=?,status='published' WHERE id=?");
  for(const row of recordedSeed({topics}).topics) update.run(JSON.stringify(row),row.audioId,row.id);
  sqlite.exec("UPDATE catalog SET revision=1");
  return result;
}
