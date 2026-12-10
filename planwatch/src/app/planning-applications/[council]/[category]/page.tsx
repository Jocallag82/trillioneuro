import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppList } from '@/components/AppCard';
import { Breadcrumbs, CtaBox, PageHeader } from '@/components/ui';
import { getCouncil, latestApplications, indexableCouncilCategories } from '@/lib/queries';
import { CATEGORY_BY_SLUG } from '@/lib/planning';
import { categoryPath, councilCategoryPath, councilPath } from '@/lib/paths';

export const revalidate = 3600;
export async function generateStaticParams() { return []; }

type P = { params: Promise<{ council: string; category: string }> };

async function load(p: P) {
  const { council, category } = await p.params;
  const [c, cat] = [await getCouncil(council), CATEGORY_BY_SLUG.get(category)];
  return c && cat ? { c, cat } : null;
}

export async function generateMetadata(p: P): Promise<Metadata> {
  const r = await load(p);
  if (!r) return { title: 'Not found', robots: { index: false } };
  return {
    title: `${r.cat.plural} — ${r.c.short_name} planning applications`,
    description: `Latest ${r.cat.plural.toLowerCase()} planning applications in ${r.c.short_name}, updated daily. Email alerts for ${r.cat.who}.`,
    alternates: { canonical: councilCategoryPath(r.c.slug, r.cat.slug) },
    // Thin pages (few applications in a year) stay out of the index but still pass link value.
    ...((await indexableCouncilCategories()).has(`${r.c.slug}/${r.cat.slug}`) ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function CouncilCategory(p: P) {
  const r = await load(p);
  if (!r) notFound();
  const { c, cat } = r;
  const apps = await latestApplications({ councilId: c.id, category: cat.slug, limit: 40 });
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { href: '/planning-applications', label: 'Planning applications' }, { href: councilPath(c.slug), label: c.short_name }, { label: cat.plural }]} />
      <PageHeader eyebrow={c.name} title={`${cat.plural} in ${c.short_name}`}>
        Planning applications for {cat.plural.toLowerCase()} lodged with {c.name}. Useful for {cat.who}. <Link className="underline" href={categoryPath(cat.slug)}>See all of Ireland</Link>.
      </PageHeader>
      <CtaBox title={`Alerts for ${cat.plural.toLowerCase()} in ${c.short_name}`}>Get each new one by email the morning it is published.</CtaBox>
      <AppList apps={apps} showCouncil={false} empty="Nothing in this category recently." />
    </div>
  );
}
