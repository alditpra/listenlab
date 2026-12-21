import { wave } from '../test/recording-fixture.mjs';
import { environment, recordedEnvironment } from '../test/local.mjs';
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Use the same API handlers with an isolated database and object store.
async function routeApi(page,client) {
  await page.route('**/api/**',async route=>{
    const req=route.request(), url=new URL(req.url());
    const path=url.pathname.slice(4)+url.search, headers=req.headers();
    const binary=path==='/audio' && req.method()==='POST';
    const data=binary?req.postDataBuffer():req.postData()?req.postDataJSON():undefined;
    const reply=await client.request(path,req.method(),data,{
      ...(headers.range?{Range:headers.range}:{}),
      ...(binary?{'Content-Type':headers['content-type'],'X-Audio-Name':headers['x-audio-name']}:{})
    });
    await route.fulfill({status:reply.status,headers:Object.fromEntries(reply.headers),body:Buffer.from(await reply.arrayBuffer())});
  });
}

for (const viewport of [{width:1366,height:768},{width:390,height:844}]) {
  test('Latihan dan daftar akun pada lebar '+viewport.width,async({page},testInfo)=>{
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.setViewportSize(viewport);
    const db=recordedEnvironment(), client=db.client();
    await routeApi(page,client);
    page.once('close',()=>db.sqlite.close());
    await page.goto('/');
    await expect(page.locator('#topic-search')).toBeVisible();
    await expect(page.locator('#topic-search')).toHaveCount(1);
    await expect(page.locator('#catalog-topbar')).toHaveCSS('position','sticky');
    if(viewport.width<1024) {
      await expect(page.locator('#open-filters')).toBeVisible();
      await page.locator('#open-filters').click();
      await expect(page.locator('#modal-root [role=dialog]')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#modal-root [role=dialog]')).toHaveCount(0);
    } else {
      await expect(page.locator('#topic-filters')).toBeVisible();
      expect(await page.locator('#topic-filters').evaluate(el=>getComputedStyle(el).overflowY)).not.toBe('scroll');
    }
    await page.locator('#topic-search').fill('zznomatchzz');
    await expect(page.locator('[data-topic-button]')).toHaveCount(0);
    await page.getByRole('button',{name:'Hapus pencarian',exact:true}).click();
    const choice=page.locator('[data-topic-button]').first();
    await expect(choice).toBeVisible();
    const id=await choice.getAttribute('data-topic-button');
    const data=await client.get();
    const topic=data.topics.find(t=>t.id===id);
    await page.screenshot({path:testInfo.outputPath('catalog.png')});
    await choice.click();
    await expect(page.locator('.lab-player h1')).toContainText(topic.title);
    await page.getByRole('button',{name:/Mulai kuis/}).click();
    for (const _ of topic.quiz) {
      await page.locator('#quiz-body button[aria-label^="Pilihan A"]').click();
      await expect(page.locator('#quiz-feedback')).toBeVisible();
      await page.locator('#quiz-body [data-focus-fallback]').click();
    }
    await expect(page.locator('.lab-result')).toBeVisible();
    await page.getByRole('button',{name:'Masuk',exact:true}).click();
    const modal=page.getByRole('dialog');
    await modal.getByRole('button',{name:'Daftar',exact:true}).click();
    await page.locator('#auth-name').fill('Pengguna Tes');
    await page.locator('#auth-email').fill(randomUUID()+'@example.org');
    await page.locator('#auth-password').fill(randomUUID());
    const synced=page.waitForResponse(r=>r.url().endsWith('/api/attempts'));
    await modal.locator('button[type=submit]').click();
    expect((await synced).ok()).toBe(true);
    await expect(page.locator('[data-delivery=result]')).toContainText('Nilai tersimpan di profilmu');
    await page.reload();
    await expect(page.locator('#account-toggle')).toBeVisible();
    const after=await client.get();
    expect(after.users[0].history[0].topicId).toBe(id);
    await page.locator('#account-toggle').click();
    await page.getByRole('menuitem',{name:'Riwayat latihan'}).click();
    const history=page.getByRole('dialog',{name:'Riwayat latihan'});
    const words=history.getByRole('button',{name:/Kosakata dari/}).first();
    if (topic.vocab.length) {
      await words.click();
      await expect(page.getByRole('dialog',{name:/Kosakata dari/})).toContainText(topic.vocab[0].word);
      await page.keyboard.press('Escape');
      await expect(words).toBeFocused();
    }
    await history.getByRole('button',{name:/Dengarkan lagi/}).first().click();
    await expect(page.locator('.lab-player h1')).toHaveText(topic.title);
    expect(errors).toEqual([]);
  });
}

test('Unggah, periksa, simpan draf privat, batalkan penggantian dan terbitkan',async({page})=>{
  const {sqlite,client}=environment(), admin=client(), guest=client();
  page.once('close',()=>sqlite.close());
  await admin.request('/auth/register','POST',{name:'Admin',email:'uji@example.org',password:randomUUID()});
  sqlite.exec("UPDATE users SET role='admin'");
  await routeApi(page,admin);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await expect(page.locator('.lab-await')).toContainText('30 draf');
  await expect(page.locator('#topic-search')).toHaveCount(0);
  await page.getByRole('button',{name:'Buka Topik & Audio'}).click();
  const upload=page.getByRole('button',{name:/^Unggah audio /}).first();
  const title=(await upload.getAttribute('aria-label')).slice('Unggah audio '.length);
  await upload.click();
  const editor=page.locator('#topic-editor');
  const pick=(name,buffer)=>editor.locator('#admin-audio-file-input').setInputFiles({name,mimeType:'audio/wav',buffer});
  const button=name=>editor.getByRole('button',{name,exact:true});
  await pick('ujian.wav',wave(8));
  await expect(editor.locator('audio')).toHaveAttribute('src',/^blob:/);
  await pick('rusak.wav',Buffer.alloc(120));
  await expect(editor.locator('#recording-error')).toContainText('sebelumnya');
  await expect(editor.locator('.ll-file-info')).toContainText('ujian.wav');
  await button('Simpan Draf').click();
  await expect(editor).toHaveCount(0);
  const saved=(await admin.get()).topics.find(t=>t.title===title);
  expect(saved.status).toBe('draft');
  expect(saved.durationSec).toBe(8);
  expect((await guest.get()).topics).toHaveLength(0);
  expect((await guest.request('/audio/'+saved.audioId)).status).toBe(404);
  await page.getByRole('button',{name:title,exact:true}).click();
  await editor.locator('#editor-nav-audio').click();
  await pick('baru.wav',wave(4));
  await expect(editor.locator('.ll-file-info')).toContainText('baru.wav');
  await button('Batalkan pilihan').click();
  await expect(editor.locator('audio')).toHaveAttribute('src','/api/audio/'+saved.audioId);
  await editor.locator('#editor-nav-preview').click();
  await button('Terbitkan').click();
  await expect(editor).toHaveCount(0);
  expect((await guest.get()).topics.map(t=>t.id)).toEqual([saved.id]);
  expect((await guest.request('/audio/'+saved.audioId,'GET',undefined,{Range:'bytes=0-9'})).status).toBe(206);
});
