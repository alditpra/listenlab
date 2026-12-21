import { mockCatalog, wave } from '../test/recording-fixture.mjs';
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const seed=JSON.parse(readFileSync(new URL('../static/seed.json',import.meta.url)));
const coffee=seed.topics.find(t=>t.id==='am-kopi-ny');
const owner={id:'fixture-owner',name:'Pengelola Uji',email:'review@example.org',role:'admin',epoch:0,progress:{},history:[]};
async function home(page,admin=false) {
  const session=admin?{users:[owner],currentUser:owner,currentUserId:owner.id,summary:{admins:1,learners:0,activity:[]}}:{};
  await mockCatalog(page,seed,session);
  await page.goto('/');
  await expect(page.locator('.lab-feature')).toBeVisible();
}
test('Pencarian nol dan satu hasil menjaga filter, fokus dan tindakan yang relevan',async({page})=>{
  await page.setViewportSize({width:1366,height:768});
  await home(page);
  const search=page.locator('#topic-search');
  const basic=page.locator('#topic-filters').getByRole('button',{name:/^Dasar/});
  await basic.click();
  await expect(page.locator('.lab-topic')).toHaveCount(12);
  await search.fill('sekolah');
  await expect(page.locator('.lab-empty')).toContainText('sekolah');
  await expect(page.locator('.lab-order')).toHaveCount(0);
  const reset=page.getByRole('button',{name:'Hapus pencarian',exact:true});
  await expect(reset).toHaveCount(1);
  await reset.press('Enter');
  await expect(search).toBeFocused();
  await expect(basic).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.lab-topic')).toHaveCount(12);
  await search.fill(coffee.title);
  await expect(page.locator('.lab-topic')).toHaveCount(1);
  await expect(page.locator('.lab-order')).toHaveCount(0);
  await expect(page.locator('#clear-search')).toBeVisible();
});

for(const width of [320,390,1366])test('Editor menampilkan langkah yang sesuai pada lebar '+width,async({page})=>{
  await page.setViewportSize({width,height:width===320?568:844});
  await home(page,true);
  await page.locator('#account-toggle').click();
  await page.getByRole('menuitem',{name:'Ruang pengelola'}).click();
  await expect(page.locator('.ll-clean')).toBeVisible();
  const fits=el=>el.scrollWidth<=el.clientWidth+1;
  expect(await page.locator('.ll-nav').evaluate(fits)).toBe(true);
  await page.getByRole('button',{name:'Tambah Topik',exact:true}).click();
  const editor=page.locator('#topic-editor');
  await expect(editor.locator('footer .primary')).toContainText('Lanjut ke Audio');
  await editor.locator('#admin-topic-title').fill('Latihan mandiri');
  for(const next of ['audio','words','quiz','preview']){
    await expect(editor.getByRole('button',{name:'Terbitkan'})).toHaveCount(0);
    await expect(editor.locator('footer .ll-draft')).toBeVisible();
    await editor.locator('footer .primary').click();
    await expect(editor.locator('#editor-nav-'+next)).toHaveAttribute('aria-current','step');
    expect(await editor.locator('.ll-steps').evaluate(fits)).toBe(true);
    expect(await editor.evaluate(fits)).toBe(true);
    if(next==='audio'){
      const file=editor.locator('input[type=file]#admin-audio-file-input');
      await expect(editor.getByLabel('URL')).toHaveCount(0);
      await file.setInputFiles({name:'latihan.wav',mimeType:'audio/wav',buffer:wave(7)});
      await expect(editor.locator('.ll-file-info')).toContainText('latihan.wav');
      await expect(editor.locator('audio')).toHaveAttribute('src',/^blob:/);
      await editor.getByRole('button',{name:'Batalkan pilihan'}).click();
      await expect(editor.locator('.needs-recording')).toBeVisible();
    }
  }
  await expect(editor.locator('footer .primary')).toContainText('Terbitkan');
  await expect(editor.locator('#editor-nav-preview')).toBeInViewport();
});

