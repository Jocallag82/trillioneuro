import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppList } from '@/components/AppCard';
import { Breadcrumbs, CtaBox, PageHeader } from '@/components/ui';
import { getCouncils, latestApplications, indexableCouncilCategories } from '@/lib/queries';
import { CATEGORIES, CATEGORY_BY_SLUG } from '@/lib/planning';
import { categoryPath, councilCategoryPath } from '@/lib/paths';

export const revalidate = 3600;
export function generateStaticParams() { return CATEGORIES.map((c) => ({ category: c.slug })); }
export const dynamicParams = false;

type P = { params: Promise<{ category: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const cat = CATEGORY_BY_SLUG.get((await params).category);
  if (!cat) return { title: 'Not found' };
  return { title: `${cat.plural} — planning applications in Ireland`, description: `New ${cat.plural.toLowerCase()} planning applications across Ireland, updated daily, with email alerts for ${cat.who}.`, alternates: { canonical: categoryPath(cat.slug) } };
}

export default async function CategoryPage({ params }: P) {
  const cat = CATEGORY_BY_SLUG.get((await params).category);
  if (!cat) notFound();
  const [apps, allCouncils, indexable] = await Promise.all([latestApplications({ category: cat.slug, limit: 40 }), getCouncils(), indexableCouncilCategories()]);
  const councils = allCouncils.filter((c) => indexable.has(`${c.slug}/${cat.slug}`));
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { href: '/planning-applications', label: 'Planning applications' }, { label: cat.plural }]} />
      <PageHeader eyebrow="All of Ireland" title={`${cat.plural}: planning applications`}>Every new planning application we classify as {cat.label.toLowerCase()}, nationwide. Popular with {cat.who}.</PageHeader>
      <div className="flex flex-wrap gap-2">
        {councils.map((c) => <Link key={c.slug} href={councilCategoryPath(c.slug, cat.slug)} className="badge badge-muted px-3 py-1.5 text-sm hover:underline">{c.short_name}</Link>)}
      </div>
      <CtaBox title={`Get ${cat.plural.toLowerCase()} by email`}>Filter by county, keyword or distance. Free for one alert.</CtaBox>
      <AppList apps={apps} />
      <p className="mt-6 text-xs text-muted">Categories are assigned automatically from each application’s description and may not be perfect.</p>
    </div>
  );
}
