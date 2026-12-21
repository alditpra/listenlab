import { mockCatalog } from '../test/recording-fixture.mjs';
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const seed = JSON.parse(readFileSync(new URL('../static/seed.json', import.meta.url)));
const topic = seed.topics.find(t => t.id === 'am-kopi-ny');

async function home(page, asAdmin = false) {
  const user = {
    id:'admin-test', role:'admin', epoch:0, history:[], progress:{},
    name:'Amalia Kusumawardani Prameswari Putri', email:'amalia.kusumawardani+pelatihan@kampus.example.org'
  };
  const session = asAdmin ? { users:[user], currentUser:user, currentUserId:user.id,
    summary:{admins:1, learners:111111, activity:[]} } : {};
  await mockCatalog(page,seed,session);
  await page.goto('/');
  await expect(page.locator('.lab-feature')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

for (const width of [320, 390, 1440]) {
  test('Kontrol tetap di tempat saat mundur dan mengulang rekaman · ' + width, async ({ page }) => {
    await page.setViewportSize({width, height:width === 320 ? 568 : 844});
    await home(page);
    await page.locator('[data-topic-button="am-kopi-ny"]').click();
    const play = page.locator('.lab-main-play');
    await expect(play).toBeVisible();
    const back = page.locator('.lab-seek').first();
    await back.click();
    const position = await play.boundingBox();
    await back.click();
    await expect(page.locator('[data-slow-hint]')).toBeVisible();
    expect(await play.boundingBox()).toEqual(position);
    await page.locator('[data-slow-hint]').click();
    const slow = page.locator('[data-speed-index="0"]');
    await expect(slow).toHaveAttribute('aria-pressed','true');
    await expect(slow).toBeFocused();
    expect(await play.boundingBox()).toEqual(position);

    await page.locator('.lab-quiz-start').click();
    for (const q of topic.quiz) {
      const answers = page.locator('#quiz-body button:not([data-focus-fallback])');
      const heights = await answers.evaluateAll(nodes => nodes.map(n => n.offsetHeight));
      await answers.getByText(q.options[(q.answer + 1) % q.options.length], {exact:true}).click();
      expect(await answers.evaluateAll(nodes => nodes.map(n => n.offsetHeight))).toEqual(heights);
      await page.locator('#quiz-body [data-focus-fallback]').click();
    }
    await expect(page.locator('.lab-result h1')).toContainText('0 dari 3');
    await expect(page.locator('.lab-result')).not.toContainText(topic.quiz[0].prompt);
    await page.getByRole('button',{name:'Dengarkan lagi'}).click();
    await expect(play).toHaveAccessibleName('Jeda');
    await expect(slow).toHaveAttribute('aria-pressed','true');
  });
}

test('Buka-tutup panel pada 30% dan 70% tanpa mengunci halaman', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await home(page);
  // Seek the real animations to reproducible frames, independent of frame rate.
  for (const progress of [.3, .7]) {
    const result = await page.evaluate(progress => {
      const trigger = document.querySelector('#open-filters');
      const root = document.querySelector('#modal-root');
      const leaving = document.querySelector('#modal-exit');
      function pauseAt(container) {
        const animations = container.getAnimations({subtree:true});
        for (const a of animations) {
          a.pause();
          a.currentTime = a.effect.getTiming().duration * progress;
        }
        const panel = container.querySelector('[data-drawer]');
        return panel.getBoundingClientRect().x;
      }
      trigger.click();
      const x = pauseAt(root);
      root.querySelector('[aria-label="Tutup saringan"]').click();
      const exitX = leaving.querySelector('[data-drawer]').getBoundingClientRect().x;
      const released = !document.querySelector('#app').inert && leaving.inert;
      const movingX = pauseAt(leaving);
      trigger.click();
      const reopenX = root.querySelector('[data-drawer]').getBoundingClientRect().x;
      return {released, x, dx:Math.abs(exitX - x), reverse:Math.abs(reopenX - movingX)};
    }, progress);
    expect(result.released).toBe(true);
    expect(result.x).toBeGreaterThan(0);
    expect(result.dx).toBeLessThan(1);
    expect(result.reverse).toBeLessThan(1);
    await expect(page.locator('#modal-exit > *')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('#open-filters')).toBeFocused();
    await expect(page.locator('#modal-root > *, #modal-exit > *')).toHaveCount(0);
    await page.mouse.click(2, 170);
  }
  await page.locator('#open-filters').click();
  const drawer = page.locator('[data-drawer]');
  await drawer.getByRole('button', {name:/^Dasar/}).click();
  expect(await drawer.evaluate(n => n.getAnimations().length)).toEqual(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).not.toHaveAttribute('inert');
});

test('Menu akun dan topik mengikuti lima ketukan cepat, Tab dan Escape', async ({page}) => {
  await page.setViewportSize({width:568,height:320});
  await home(page, true);
  const rapid = el => { for (let i=0; i<5; i++) el.click(); };
  const trigger = page.locator('#account-toggle');
  await trigger.evaluate(rapid);
  await expect(trigger).toHaveAttribute('aria-expanded','true');
  await expect(page.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.locator('#account-menu')).toHaveAttribute('inert');
  await trigger.click();
  await page.getByRole('menuitem',{name:'Ruang pengelola'}).click();
  await page.locator('.ll-nav button').filter({hasText:'Topik & Audio'}).click();
  const first = page.locator('.ll-more > button').first();
  await first.scrollIntoViewIfNeeded();
  await first.evaluate(rapid);
  await expect(first).toHaveAttribute('aria-expanded','true');
  const menu = page.locator('.ll-more[data-open] .ll-menu');
  const rect = await menu.boundingBox();
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.y + rect.height).toBeLessThanOrEqual(320);
  await first.focus();
  await page.keyboard.press('Tab');
  await expect(menu.locator('button').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(first).toBeFocused();
  await expect(page.locator('.ll-more[data-open]')).toHaveCount(0);
  await first.click();
  await menu.locator('button').first().click();
  await expect(page.locator('#topic-editor')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(first).toBeFocused();
});

test.describe('Preferensi gerak dan layar sentuh', () => {
  test.use({hasTouch:true, isMobile:true, reducedMotion:'reduce', viewport:{width:768,height:1024}});
  test('Profil panjang terbaca dan input tablet tidak mengecil', async ({page}) => {
    await home(page, true);
    const size = el => parseFloat(getComputedStyle(el).fontSize);
    expect(await page.locator('#topic-search').evaluate(size)).toBeGreaterThanOrEqual(16);
    await page.locator('#account-toggle').tap();
    await page.getByRole('menuitem',{name:'Profil saya'}).tap();
    await expect(page.locator('#profile-name')).toBeVisible();
    expect(await page.locator('#profile-name').evaluate(size)).toBeGreaterThanOrEqual(16);
    expect(await page.locator('#modal-root [role=dialog]').evaluate(n => n.getAnimations().length)).toBe(0);
    await page.setViewportSize({width:320,height:568});
    for (const el of await page.locator('.lab-profile-head :is(h3,p)').all()) {
      expect(await el.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#account-toggle')).toBeFocused();
  });
});

test('Tema tidak memicu toast dan pintasan keyboard tidak menganimasikan kecepatan', async ({page}) => {
  await home(page);
  await page.locator('button[title^="Ganti ke tampilan"]').evaluate(el => {
    for (let i=0; i<5; i++) document.querySelector('button[title^="Ganti ke tampilan"]').click();
  });
  await expect(page.locator('#toast')).toBeEmpty();
  await expect(page.locator('html')).not.toHaveClass(/theme-anim/);
  await page.locator('[data-topic-button="am-kopi-ny"]').click();
  await page.keyboard.press('[');
  await expect(page.locator('[data-speed-index="0"]')).toHaveAttribute('aria-pressed','true');
  expect(await page.locator('.lab-speed-highlight').evaluate(n => getComputedStyle(n).transitionDuration)).toBe('0s');
});
