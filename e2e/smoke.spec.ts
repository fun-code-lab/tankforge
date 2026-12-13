import { expect, test } from './support/page';

test('renders a styled page with a canvas', async ({ page }, testInfo) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);

  const app = page.locator('#app');
  const canvas = app.locator('#field canvas');
  await expect(page.locator('body')).toHaveCSS(
    'background-color',
    'rgb(20, 26, 30)',
  );
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute('width', '1152');
  await expect(canvas).toHaveAttribute('height', '640');
  await expect(app).toHaveCSS('width', '1152px');
  await expect(app).toHaveCSS('height', '720px');
  await expect(canvas).toHaveCSS('width', '1152px');
  await expect(canvas).toHaveCSS('height', '640px');
  await page.screenshot({ path: testInfo.outputPath('field.png') });

  await page.setViewportSize({ width: 1024, height: 640 });
  await expect(app).toHaveCSS('width', '1024px');
  await expect(app).toHaveCSS('height', '640px');
  const ratio = await canvas.evaluate((element) => {
    const { width, height } = element.getBoundingClientRect();
    return width / height;
  });
  expect(ratio).toBeCloseTo(1152 / 640);
});

test('runs under the CSP without violations or external requests', async ({
  page,
  context,
}) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__tankforge?.ready === true);

  const policy = page.locator('meta[http-equiv="Content-Security-Policy"]');
  await expect(policy).toHaveAttribute(
    'content',
    /(?:^|; )default-src 'self'(?:;|$)/,
  );
  await expect(policy).toHaveAttribute(
    'content',
    /(?:^|; )script-src 'self'(?:;|$)/,
  );
  expect(await context.cookies()).toEqual([]);
});

test('works from a sub-path', async ({ page }) => {
  const response = await page.goto('/tankforge/');
  expect(response?.ok()).toBe(true);
  await page.waitForFunction(() => window.__tankforge?.ready === true);
  expect(new URL(page.url()).pathname).toBe('/tankforge/');

  const stylesheet = page.locator('link[rel="stylesheet"]');
  const entry = page.locator('script[type="module"][src]');
  await expect(stylesheet).toHaveAttribute('href', /^\.\/assets\/[^/]+\.css$/);
  await expect(entry).toHaveAttribute('src', /^\.\/assets\/[^/]+\.js$/);
});
