import { expect, test } from '@playwright/test';

const samples = ['demo-dragons-garden', 'demo-space-adventure', 'demo-brave-fox'];

for (const width of [375, 1280]) {
  test.describe(`sample library at ${width}px`, () => {
    test.use({ locale: 'he-IL', viewport: { width, height: 900 }, hasTouch: true });

    test('each sample opens, turns pages, and retains the page after reload', async ({ page, context, browserName }) => {
      test.skip(browserName !== 'chromium', 'Uses browser-level Chromium touch input');
      await page.goto('/welcome#showcase');
      const session = await context.newCDPSession(page);
      const touch = (type, touchPoints = []) => session.send('Input.dispatchTouchEvent', { type, touchPoints });

      async function swipe(art, dx, dy) {
        const box = await art.boundingBox();
        const start = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 3) };
        await touch('touchStart', [start]);
        await touch('touchMove', [{ x: start.x + dx, y: start.y + dy }]);
        await touch('touchEnd');
      }

      for (const id of samples) {
        const path = `/samples/${id}`;
        await page.locator(`#showcase a[href="${path}"]`).click();
        const article = page.locator('article.sample-page');
        await expect(article).toBeVisible();
        const art = article.locator('img');
        await expect.poll(() => art.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
        await swipe(art, 65, 100);
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await swipe(art, 100, 0);
        await expect(page).toHaveURL(new RegExp(`${path}\\?page=1$`));
        await expect.poll(() => art.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);

        await page.keyboard.press('ArrowLeft');
        await expect(page).toHaveURL(new RegExp(`${path}\\?page=2$`));
        await page.reload();
        await expect(article).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`${path}\\?page=2$`));
        await swipe(art, -100, 0);
        await expect(page).toHaveURL(new RegExp(`${path}\\?page=1$`));
        await page.locator('header a[href="/welcome#showcase"]').click();
      }
    });
    // Use a fresh context for native taps. Chromium may suppress the click
    // after a low-level CDP gesture even when both touch events hit the button.
    test('the page buttons respond to touch taps', async ({ page }) => {
      await page.goto('/samples/demo-dragons-garden');
      await page.getByRole('button', { name: 'פותחים את הספר', exact: true }).tap();
      await expect(page).toHaveURL(/\?page=1$/);
      await page.getByRole('button', { name: 'הקודם', exact: true }).tap();
      await expect(page).toHaveURL(/\/samples\/demo-dragons-garden$/);
    });
  });
}
