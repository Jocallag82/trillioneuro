import type { MetadataRoute } from 'next';
import { CATEGORIES, COUNCILS } from '@/lib/planning';
import { AUDIENCES, GUIDES } from '@/lib/content';
import { categoryPath, councilCategoryPath, councilPath } from '@/lib/paths';
import { siteUrl } from '@/lib/site';
import { getCouncils, indexableCouncilCategories } from '@/lib/queries';

export const revalidate = 21600;

// /sitemap.xml: static pages and hubs. Application pages are in /sitemaps/<n>.xml (src/app/sitemaps/[file]/route.ts),
// all listed by /sitemap-index.xml, which robots.txt points to.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const [councils, indexable] = await Promise.all([getCouncils(), indexableCouncilCategories()]);
  const fresh = new Map(councils.map((c) => [c.slug, c.latest_received ? new Date(c.latest_received) : undefined]));
  const newest = councils.map((c) => c.latest_received).filter(Boolean).sort().pop();
  const now = newest ? new Date(newest) : undefined;
  return [
    { url: `${base}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/planning-applications`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/guides`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/pricing`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/data-sources`, changeFrequency: 'weekly', priority: 0.3 },
    { url: `${base}/tools/observation-deadline`, changeFrequency: 'yearly', priority: 0.6 },
    ...GUIDES.map((g) => ({ url: `${base}/guides/${g.slug}`, lastModified: new Date(g.updated), priority: 0.6 })),
    ...AUDIENCES.map((a) => ({ url: `${base}/for/${a.slug}`, priority: 0.6 })),
    ...COUNCILS.map((c) => ({ url: `${base}${councilPath(c.slug)}`, lastModified: fresh.get(c.slug), changeFrequency: 'daily' as const, priority: 0.8 })),
    ...CATEGORIES.map((c) => ({ url: `${base}${categoryPath(c.slug)}`, changeFrequency: 'daily' as const, priority: 0.7 })),
    ...COUNCILS.flatMap((c) => CATEGORIES.filter((cat) => indexable.has(`${c.slug}/${cat.slug}`))
      .map((cat) => ({ url: `${base}${councilCategoryPath(c.slug, cat.slug)}`, changeFrequency: 'weekly' as const, priority: 0.5 }))),
  ];
}
