import { applicationSitemapRows } from '@/lib/sitemaps';
import { siteUrl } from '@/lib/site';

// /sitemaps/<n>.xml — rendered on first request and cached for 6 hours, so new files appear as the
// dataset grows without a redeploy (generateSitemaps would fix the set of files at build time).
export const revalidate = 21600;
export const dynamicParams = true;
export async function generateStaticParams() { return []; }

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const m = /^([1-9]\d{0,3})\.xml$/.exec((await params).file);
  if (!m) return new Response('Not found', { status: 404 });
  const rows = await applicationSitemapRows(Number(m[1]));
  if (!rows.length) return new Response('Not found', { status: 404 });
  const base = siteUrl();
  const urls = rows.map((r) => `<url><loc>${base}/application/${r.council_slug}/${r.slug}</loc>${r.changed ? `<lastmod>${r.changed}</lastmod>` : ''}</url>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
