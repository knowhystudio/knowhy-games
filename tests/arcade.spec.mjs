import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const shotDir = process.env.ARCADE_SHOTS;
const desktop = { width: 1440, height: 900 };
const widths = [desktop, { width: 1024, height: 768 }, { width: 390, height: 844 }];

async function capture(page, name) {
  if (!shotDir) return;
  await mkdir(shotDir, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(shotDir, name + '.png'), fullPage: true, animations: 'disabled' });
}

async function checkWidth(page) {
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]))
    .toEqual([page.viewportSize().width, page.viewportSize().width]);
}

async function checkButtonSize(button) {
  const bounds = await button.boundingBox();
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  expect(bounds.width).toBeGreaterThanOrEqual(44);
}

function captureErrors(page) {
  const problems = [];
  page.on('console', message => {
    if (message.type() === 'error' || /content security policy/i.test(message.text())) problems.push(message.text());
  });
  page.on('pageerror', error => problems.push(error.message));
  return problems;
}

async function shoot(page, mobile) {
  if (mobile) {
    const field = await page.locator('canvas').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: field.x + field.width / 2, y: field.y + field.height * 0.7 }],
    });
    await expect(page.locator('#score')).not.toHaveText('000000');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.keyboard.down('Space');
    await expect(page.locator('#score')).not.toHaveText('000000');
    await page.keyboard.up('Space');
  }
}

for (const viewport of widths) {
  test.describe(`${viewport.width}px`, () => {
    const mobile = viewport.width === 390;
    test.use({ viewport, hasTouch: mobile, isMobile: mobile });

    test('shelf, game, permanent upgrades and D1 leaderboard', async ({ page }) => {
      const problems = captureErrors(page);
      await page.goto('/');
      await expect(page.locator('.game-card:visible')).toHaveCount(6);
      await expect(page.locator('img[src$=".svg"]')).toHaveCount(7);
      expect(await page.locator('img[src$=".svg"]').evaluateAll(images =>
        images.every(image => image.complete && image.naturalWidth > 0))).toBe(true);
      await checkWidth(page);
      await capture(page, `home-${viewport.width}`);
      await page.getByRole('button', { name: 'Logic', exact: true }).click();
      await expect(page.locator('.game-card:visible')).toHaveCount(3);
      await page.getByRole('button', { name: 'All 6' }).click();

      if (viewport.width === 1440) {
        await page.locator('#daynight').click();
        await capture(page, 'home-dark-1440');
        await page.locator('#daynight').click();
      }
      for (const link of await page.locator('.card-details').evaluateAll(links => links.map(link => link.href))) {
        const detailsPage = await page.request.get(link);
        expect(detailsPage.ok()).toBeTruthy();
        expect(await detailsPage.text()).toContain('<details class="detail-section detail-accordion"');
      }
      await page.getByRole('link', { name: 'Play Signal Drift' }).click();
      await expect(page.getByRole('heading', { name: 'Signal Drift', exact: true })).toBeVisible();
      await checkWidth(page);
      await checkButtonSize(page.locator('#mute'));
      await checkButtonSize(page.locator('#pause'));
      await expect(page.locator('details[open]')).toHaveCount(0);
      await page.getByText('Controls', { exact: true }).click();
      await expect(page.locator('details[open]')).toHaveCount(1);
      await page.getByText('Controls', { exact: true }).click();
      await capture(page, `flight-deck-${viewport.width}`);

      await page.locator('#start').click();
      await checkWidth(page);
      await page.locator('#mute').click();
      await expect(page.locator('#mute')).toHaveAttribute('aria-pressed', 'true');
      await page.locator('canvas').focus();
      await shoot(page, mobile);
      await capture(page, `gameplay-${viewport.width}`);
      await page.keyboard.press('Escape');
      await expect(page.locator('#pause-panel')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#pause-panel')).toBeHidden();
      await page.locator('#pause').click();
      await page.mouse.click(3, 3);
      await expect(page.locator('#pause-panel')).toBeHidden();
      await page.locator('#pause').click();
      await page.locator('#end-run').click();
      const firstCredits = Number(await page.locator('#wallet').textContent());
      expect(firstCredits).toBeGreaterThanOrEqual(2);
      await page.locator('#start').click();
      await shoot(page, mobile);
      await page.locator('#pause').click();
      await page.locator('#end-run').click();
      const credits = Number(await page.locator('#wallet').textContent());
      expect(credits).toBeGreaterThanOrEqual(firstCredits + 2);

      await page.locator('#open-upgrades').click();
      await expect(page.locator('#upgrade-panel')).toBeVisible();
      await checkWidth(page);
      await page.locator('[data-upgrade="firepower"]').click();
      await expect(page.locator('#balance')).toHaveText(String(credits - 4));
      await expect(page.locator('.pips .active')).toHaveCount(1);
      await capture(page, `upgrades-${viewport.width}`);
      await page.keyboard.press('Escape');
      await expect(page.locator('#upgrade-panel')).toBeHidden();
      await page.locator('#open-upgrades').click();
      await page.mouse.click(3, 3);
      await expect(page.locator('#upgrade-panel')).toBeHidden();

      await page.locator('#publish').click();
      await expect(page.locator('#board-mode')).toHaveText('Global Top 10');
      await page.locator('#nickname').fill('Pilot ' + viewport.width);
      const post = page.waitForResponse(response =>
        response.url().endsWith('/api/leaderboard') && response.request().method() === 'POST');
      await page.locator('#send-score').click();
      expect((await post).status()).toBe(201);
      await expect(page.locator('#board-rows')).toContainText('Pilot ' + viewport.width);
      await expect(page.locator('#board-status')).toContainText('Global rank #');
      await checkWidth(page);
      await capture(page, `global-top-10-${viewport.width}`);
      await page.keyboard.press('Escape');
      await expect(page.locator('#board-panel')).toBeHidden();
      await page.locator('#open-board').click();
      await page.mouse.click(3, 3);
      await expect(page.locator('#board-panel')).toBeHidden();

      await page.reload();
      await page.locator('#open-upgrades').click();
      await expect(page.locator('.pips .active')).toHaveCount(1);
      await page.locator('#reset').click();
      await page.locator('#cancel-reset').click();
      await expect(page.locator('.pips .active')).toHaveCount(1);
      await page.locator('#reset').click();
      await page.locator('#confirm-reset').click();
      await expect(page.locator('.pips .active')).toHaveCount(0);
      expect(problems).toEqual([]);
    });
  });
}

test('static preview scores survive reload and Chinese footer links use functional labels', async ({ page, baseURL }) => {
  const staticUrl = new URL('/?lang=zh-CN', baseURL);
  staticUrl.port = String(Number(staticUrl.port) + 1);
  const problems = captureErrors(page);
  await page.goto(staticUrl.href);
  await expect(page.getByRole('link', { name: 'AI 工具与教程' })).toHaveAttribute('href', 'https://lab.knowhy.net/');
  await expect(page.getByRole('link', { name: '返回 KNOWHY 主站' })).toHaveAttribute('href', 'https://knowhy.net/');
  await page.getByRole('link', { name: '开玩 Signal Drift' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await page.locator('#start').click();
  await shoot(page, false);
  await page.locator('#pause').click();
  await page.locator('#end-run').click();
  await page.locator('#publish').click();
  await expect(page.locator('#board-mode')).toHaveText('本地最佳');
  await page.locator('#nickname').fill('星轨测试');
  await page.locator('#send-score').click();
  await expect(page.locator('#board-status')).toContainText('已保存在当前设备');
  await page.reload();
  await page.locator('#open-board').click();
  await expect(page.locator('#board-rows')).toContainText('星轨测试');
  await capture(page, 'local-best-zh-1280');
  expect(problems).toEqual([]);
});
