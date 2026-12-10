import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Breadcrumbs, CtaBox, JsonLd } from '@/components/ui';
import { GUIDES } from '@/lib/content';
import { siteUrl } from '@/lib/site';
import { fmtDate } from '@/lib/util';

export const dynamicParams = false;
export function generateStaticParams() { return GUIDES.map((g) => ({ slug: g.slug })); }

type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const key = (await params).slug;
  const g = GUIDES.find((x) => x.slug === key);
  return g ? { title: g.title, description: g.description, alternates: { canonical: `/guides/${g.slug}` }, openGraph: { type: 'article', siteName: 'Planwatch.ie', locale: 'en_IE', title: g.title, description: g.description } } : {};
}

export default async function GuidePage({ params }: P) {
  const key = (await params).slug;
  const g = GUIDES.find((x) => x.slug === key);
  if (!g) notFound();
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { href: '/guides', label: 'Guides' }, { label: g.title }]} />
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.description, dateModified: g.updated,
        mainEntityOfPage: `${siteUrl()}/guides/${g.slug}`, author: { '@type': 'Organization', name: 'Planwatch.ie' }, publisher: { '@type': 'Organization', name: 'Planwatch.ie' } }} />
      <article className="prose-pw">
        <h1 className="text-3xl text-ink sm:text-4xl">{g.title}</h1>
        <p className="text-sm text-muted">Updated {fmtDate(g.updated)}</p>
        <div dangerouslySetInnerHTML={{ __html: g.body }} />
      </article>
      <CtaBox title="Never miss a planning application near you">Free email alerts for one area, with the estimated observation deadline.</CtaBox>
    </div>
  );
}
