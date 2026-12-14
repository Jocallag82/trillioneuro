import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { db, runCron } from './helpers';

test.describe.configure({ mode: 'serial' });

async function jsonLd(page: Page) {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.map((b) => JSON.parse(b)); // throws on invalid JSON
}
async function a11y(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
}

let appUrl = '';

test('daily pipeline loads the national dataset and Dublin City lists, and records each stage', async ({ request }) => {
  const r = await runCron(request);
  expect(r.ok).toBe(true);
  expect(r.ingest.result).toMatchObject({ fetched: 80, inserted: 80, done: true });
  expect(r.councilFeeds.result).toMatchObject({ dublinCity: { fetched: 1, records: 2, unreadable: 0, inserted: 2, stale: false } });
  const [{ n }] = await db`select count(*)::int n from applications`;
  expect(n).toBe(82);
  const runs = await db`select job, status from job_runs order by id`;
  expect(runs.map((x) => x.status)).not.toContain('error');
  expect(r.councilFeeds.status).toBe('ok'); // not 'partial': nothing unreadable, lists current
  expect(runs.map((x) => x.job)).toEqual(['ingest', 'council-feeds', 'match', 'digest', 'tracking', 'maintenance', 'freshness']);
  const [a] = await db`select c.slug, a.slug app from applications a join councils c on c.id = a.council_id where c.slug = 'galway-county' order by a.id limit 1`;
  appUrl = `/application/${a.slug}/${a.app}`;
});

test('home page: content, structured data, accessibility', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page).toHaveTitle(/Planwatch\.ie/);
  const ld = await jsonLd(page);
  expect(ld.map((x) => x['@type'])).toEqual(expect.arrayContaining(['WebSite', 'FAQPage']));
  // Outside production the site must never be indexable.
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
  await a11y(page);
});

test('council and category landing pages', async ({ page }) => {
  for (const path of ['/planning-applications', '/planning-applications/galway-county', '/planning-applications/galway-county/extensions', '/planning-applications/category/new-homes']) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const types = (await jsonLd(page)).map((x) => x['@type']);
    expect(types, path).toContain('BreadcrumbList');
  }
  await a11y(page);
});

test('Dublin City application from the weekly lists has a page, with no applicant name', async ({ page }) => {
  const [a] = await db`select a.slug from applications a join councils c on c.id = a.council_id where c.slug = 'dublin-city' and a.app_number = 'WEB9001/26'`;
  const res = await page.goto(`/application/dublin-city/${a.slug}`);
  expect(res?.status()).toBe(200);
  await expect(page.getByText('Single storey extension to the rear and a new rooflight').first()).toBeVisible();
  expect(await page.content()).not.toContain('Test Applicant');
});

test('application page shows the deadline estimate and tracking', async ({ page }) => {
  const res = await page.goto(appUrl);
  expect(res?.status()).toBe(200);
  await expect(page.getByText('Observations', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Track it — free' })).toBeVisible();
  const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
  expect(canonical).toBe(`http://localhost:3400${appUrl}`);
  await a11y(page);
});

test('search finds applications and unknown pages 404', async ({ page }) => {
  await page.goto('/search?q=dwelling');
  await expect(page.locator('main a[href^="/application/"]').first()).toBeVisible();
  expect((await page.goto('/application/galway-county/does-not-exist'))?.status()).toBe(404);
  expect((await page.goto('/planning-applications/atlantis'))?.status()).toBe(404);
});

test('pricing, tools, legal and auth pages are accessible', async ({ page }) => {
  for (const path of ['/pricing', '/tools/observation-deadline', '/for/builders', '/guides/how-to-object-to-a-planning-application', '/privacy', '/terms', '/contact', '/login', '/register']) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await a11y(page);
  }
});

test('sitemaps list landing and application pages', async ({ request }) => {
  // The index is built with the app and refreshed every 6 hours, so check paths, not hosts.
  const index = await (await request.get('/sitemap-index.xml')).text();
  expect(index).toMatch(/<loc>https?:\/\/[^<]+\/sitemap\.xml<\/loc>/);
  const hubs = await (await request.get('/sitemap.xml')).text();
  expect(hubs).toContain('/planning-applications/galway-county</loc>');
  // Application sitemaps render on demand, so they always reflect the live data.
  const apps = await (await request.get('/sitemaps/1.xml')).text();
  expect(apps).toContain(`<loc>http://localhost:3400${appUrl}</loc>`);
  expect(apps).toMatch(/<lastmod>2026-\d\d-\d\d<\/lastmod>/);
  expect((await request.get('/sitemaps/0.xml')).status()).toBe(404);
  expect((await request.get('/sitemaps/999.xml')).status()).toBe(404);
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /'); // non-production
});

test('observation deadline calculator works in the browser', async ({ page }) => {
  await page.goto('/tools/observation-deadline');
  const input = page.locator('input[type="date"]');
  await input.fill('2026-12-15');
  // Five weeks beginning on the received date, with 24 Dec–1 Jan disregarded (s.251, 2000 Act; s.402, 2024 Act).
  await expect(page.locator('[aria-live="polite"]')).toContainText('Wednesday 27 January 2027');
  // Two weeks for small-scale solar and heat pump applications.
  await page.getByRole('checkbox').check();
  await expect(page.locator('[aria-live="polite"]')).toContainText('Wednesday 6 January 2027');
});
