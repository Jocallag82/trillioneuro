import { applicationSitemapCount } from '@/lib/sitemaps';
import { siteUrl } from '@/lib/site';
import { log, errMsg } from '@/lib/log';

export const revalidate = 21600;

// Sitemap index (robots.txt points here): /sitemap.xml (static pages and hubs) + /sitemaps/<n>.xml (applications).
export async function GET() {
  let n = 0;
  try {
    n = await applicationSitemapCount();
  } catch (e) {
    if (process.env.NEXT_PHASE !== 'phase-production-build') throw e; // keep serving the last good index
    log('warn', 'sitemap_index.count_failed', { error: errMsg(e) });
  }
  const base = siteUrl();
  const files = [`${base}/sitemap.xml`, ...Array.from({ length: n }, (_, i) => `${base}/sitemaps/${i + 1}.xml`)];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map((f) => `  <sitemap><loc>${f}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
