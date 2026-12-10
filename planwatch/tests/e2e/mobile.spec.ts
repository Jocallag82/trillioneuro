import { test, expect } from '@playwright/test';
import { db } from './helpers';

test('key pages fit a phone screen without sideways scrolling', async ({ page }) => {
  const [a] = await db`select c.slug, a.slug app from applications a join councils c on c.id = a.council_id order by a.id limit 1`;
  for (const path of ['/', '/pricing', '/planning-applications/galway-county', `/application/${a.slug}/${a.app}`, '/register']) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
  }
});
