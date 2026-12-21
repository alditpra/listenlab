import assert from 'node:assert/strict';
import { createLab } from '../src/lib/client/runtime.js';

export function installBrowser(client) {
  const store = () => {
    const data = new Map();
    return {
      setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k) ?? null,removeItem:k=>data.delete(k),
      get length(){return data.size;},key:i=>[...data.keys()][i]
    };
  };
  const target = () => ({
    classList:{add(){},remove(){},toggle(){},contains(){return false;}},
    addEventListener(){},removeEventListener(){},querySelectorAll:()=>[],querySelector:()=>null,
    focus(){},setAttribute(k,v){this[k]=v;},scrollIntoView(){},style:{}
  });
  const elements = Object.fromEntries(['app','modal-root','quick-mp3-input','catalog-results',
    'topic-editor','editor-transfer','quick-transfer','save-warning','quiz-body','quiz-progress'].map(k=>[k,target()]));
  globalThis.window = {...target(),navigator,matchMedia:q=>({...target(),matches:q.includes('1024px')}),scrollTo(){}};
  globalThis.document = {...target(),getElementById:id=>elements[id],documentElement:target(),contains:()=>false};
  globalThis.Audio = class {
    currentTime=0;
    paused=true;
    getAttribute(name){return this[name];}
    get src(){return this.url;}
    set src(v) { this.url=v; this.duration=20; queueMicrotask(()=>this.onloadedmetadata?.()); }
    play(){this.paused=false;this.onplaying?.();return Promise.resolve();}
    pause(){this.paused=true;this.onpause?.();} load(){} removeAttribute(){this.url='';}
  };
  for (const key of ['localStorage','sessionStorage']) {
    Object.defineProperty(globalThis,key,{value:store(),configurable:true});
  }
  globalThis.fetch = async (url,{method,body,headers}) => client.request(
    url.slice(4),method,body instanceof File?new Uint8Array(await body.arrayBuffer()):body && JSON.parse(body),headers
  );
}

export function mount() {
  return createLab(app => {
    const s=app.state;
    if (s.view === 'home') {
      assert.match(app.renderTopHeader(app.renderTopicSearch()),/ListenLab/);
      app.renderFilterGroups(true);
      app.renderCatalog();
    } else if (s.view === 'quiz') {
      app.renderQuizBody();
      app.renderQuizProgress();
    } else if (s.view === 'result') {
      assert.ok(s.resultTopic?.total>0);
    } else if (s.view === 'admin') {
      const page={summary:app.renderAdminSummaryTab,topics:app.renderAdminTopicsTab,
        users:app.renderAdminUsersTab,accents:app.renderAdminAccentsTab,
        categories:app.renderAdminCategoriesTab,backup:app.renderAdminBackup};
      assert.ok(page[s.adminTab]());
    }
    app.renderNotice(s.view);
  });
}
