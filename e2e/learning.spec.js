import { mockCatalog } from '../test/recording-fixture.mjs';
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const seed = JSON.parse(readFileSync(new URL('../static/seed.json', import.meta.url)));
const lesson = seed.topics.find(t => t.id === 'am-kopi-ny');

async function checkWidth(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function answer(page, index, correct) {
  const question = lesson.quiz[index];
  const option = question.options[correct ? question.answer : (question.answer+1)%question.options.length];
  const prompt=page.locator('#quiz-body h2');
  const start=await prompt.evaluate(el=>el.getBoundingClientRect().top+scrollY);
  await page.locator('#quiz-body button').getByText(option, {exact:true}).click();
  await expect(page.locator('#quiz-body [data-focus-fallback]')).toBeFocused();
  await expect(page.locator('#quiz-feedback')).toBeVisible();
  const end=await prompt.evaluate(el=>el.getBoundingClientRect().top+scrollY);
  expect(Math.abs(start-end)).toBeLessThan(1);
  await page.locator('#quiz-body [data-focus-fallback]').click();
}

for (const width of [1366,768,390,320]) {
  test('Katalog, audio, jeda, filter, hasil dan putar ulang · ' + width, async ({page}, testInfo) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewportSize({width,height: width === 320 ? 568 : width === 390 ? 844 : width === 768 ? 1024 : 768});
    await page.emulateMedia({colorScheme:width===390 ? 'dark' : 'light',reducedMotion:'reduce'});
    await mockCatalog(page,seed);
    await page.goto('/');
    const cards = page.locator('.lab-topic');
    await expect(cards).toHaveCount(18);
    await expect(page.locator('#connection-test')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Masuk',exact:true})).toHaveCount(1);
    await expect(page.locator('#search-suggestions option[value="to-go"]')).toHaveCount(0);
    await expect(page.locator('#catalog-results')).not.toContainText('to-go');
    await expect(page.locator('.lab-list')).toHaveCSS('border-radius','12px');
    const first=await cards.first().boundingBox();
    const second=await cards.nth(1).boundingBox();
    expect(second.y).toBeGreaterThanOrEqual(first.y+first.height-1);
    await expect(cards.locator('.lab-cue')).toHaveCount(0);
    await checkWidth(page);
    await page.screenshot({path:testInfo.outputPath('grid.png')});
    await page.locator('[data-topic-button="am-kopi-ny"]').click();
    const play = page.locator('.lab-main-play');
    await expect(play).toHaveAccessibleName('Putar');
    expect((await play.boundingBox()).width).toBeGreaterThanOrEqual(84);
    await checkWidth(page);
    await page.screenshot({path:testInfo.outputPath('player.png')});
    await play.click();
    await expect(play).toHaveAccessibleName('Jeda');
    await play.click();
    const timeline = page.locator('[data-scrubber-input]');
    const pausedAt = Number(await timeline.inputValue());
    await page.getByRole('button',{name:'Maju 5 detik'}).click();
    await expect(timeline).toHaveValue(String(Number((pausedAt + 5).toFixed(1))));
    await page.getByRole('button',{name:/Mulai kuis/}).click();
    await answer(page,0,true);
    await expect(page.locator('#quiz-progress')).toContainText('2/3');
    await checkWidth(page);
    await page.getByRole('button',{name:'Pemutar'}).click();
    await page.getByRole('button',{name:'Kembali',exact:true}).click();
    await expect(page.locator('.lab-feature')).toContainText('Soal 2 dari 3');
    await page.reload();
    if (width < 1024) await page.locator('#open-filters').click();
    const panel = page.locator(width < 1024 ? '#modal-root' : '#topic-filters');
    await panel.getByRole('button',{name:/Sedang dikerjakan/}).click();
    if (width < 1024) await panel.getByRole('button',{name:'Lihat 1 topik'}).click();
    await expect(cards).toHaveCount(1);
    await cards.first().locator('.topic-card-link').click();
    await expect(page.locator('#quiz-progress')).toContainText('2/3');
    await answer(page,1,false);
    await answer(page,2,true);
    await expect(page.locator('.lab-result h1')).toHaveText('2 dari 3 jawaban benar');
    await expect(page.locator('.lab-result-status')).toHaveText('Belum lulus');
    await expect(page.locator('.lab-result details,.lab-result [data-replay]')).toHaveCount(0);
    await expect(page.locator('.lab-result')).not.toContainText(lesson.quiz[1].prompt);
    const lines=await page.locator('.lab-result-guest button').evaluate(el=>{
      const r=document.createRange();r.selectNodeContents(el);
      return new Set(Array.from(r.getClientRects(),box=>box.top)).size;
    });
    expect(lines).toBe(1);
    await checkWidth(page);
    await page.screenshot({path:testInfo.outputPath('result.png'),fullPage:true});
    await page.getByRole('button',{name:'Dengarkan lagi'}).click();
    await expect(play).toHaveAccessibleName('Jeda');
    await expect(page.locator('[data-speed-index="1"]')).toHaveAttribute('aria-pressed','true');
    expect(Number(await timeline.inputValue())).toBeLessThan(2);
    expect(errors).toEqual([]);
  });
}
