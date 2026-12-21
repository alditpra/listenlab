import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUi } from '../src/lib/client/shared/ui.js';

test('Pesan menunggu tab aktif dan tidak ditutup oleh timer pesan sebelumnya', t => {
  t.mock.timers.enable({apis:['setTimeout', 'Date']});
  const tokens = new Set(['opacity-0']);
  const toast = {classList:{
    add: value => tokens.add(value),
    remove: value => tokens.delete(value),
    replace: (a,b) => { if (tokens.delete(a)) tokens.add(b); }
  }};
  const win = globalThis.window, doc = globalThis.document;
  t.after(() => {globalThis.window = win; globalThis.document = doc;});
  globalThis.window = {matchMedia: () => new EventTarget()};
  globalThis.document = Object.assign(new EventTarget(), {
    hidden:false, getElementById:key => key === 'toast' ? toast : null
  });
  const ui = createUi({
    progress:{failedSaves:new Set()}, attachHandlers(){},
    listen:(target, name, fn) => target.addEventListener(name,fn)
  });
  function hide(hidden) {
    document.hidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  ui.showToast('Tersimpan.');
  t.mock.timers.tick(1000);
  hide(true);
  t.mock.timers.tick(10000);
  assert.ok(tokens.has('opacity-100'));
  hide(false);
  t.mock.timers.tick(1399);
  assert.ok(tokens.has('opacity-100'));
  t.mock.timers.tick(1);
  assert.ok(tokens.has('opacity-0'));

  ui.showToast('Tersimpan.');
  t.mock.timers.tick(750);
  hide(true);
  ui.showToast('Gagal menyimpan.');
  t.mock.timers.tick(10000);
  hide(false);
  t.mock.timers.tick(4499);
  assert.ok(tokens.has('opacity-100'));
  assert.match(toast.innerHTML, /Gagal menyimpan/);
  t.mock.timers.tick(1);
  assert.ok(tokens.has('opacity-0'));
  assert.equal(ui.toastTimer,null);
});
