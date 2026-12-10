import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppList } from '@/components/AppCard';
import { Breadcrumbs, CtaBox, JsonLd, PageHeader, Stat, Notice } from '@/components/ui';
import { categoryCounts, councilStats, getCouncil, latestApplications } from '@/lib/queries';
import { CATEGORY_BY_SLUG } from '@/lib/planning';
import { councilCategoryPath, councilPath } from '@/lib/paths';
import { fmtDate, fmtNum, staleSince } from '@/lib/util';
import { siteUrl } from '@/lib/site';

export const revalidate = 3600;
export async function generateStaticParams() { return []; }

type P = { params: Promise<{ council: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await getCouncil((await params).council);
  if (!c) return { title: 'Council not found', robots: { index: false } };
  const s = await councilStats(c.id);
  return {
    title: `${c.short_name} planning applications & search`,
    description: `${s.month ? `${s.month} new planning applications in ${c.short_name} in the last 30 days. ` : ''}Search by address or type, see decisions and deadlines, and get free email alerts.`.slice(0, 155),
    alternates: { canonical: councilPath(c.slug) },
  };
}

export default async function CouncilPage({ params }: P) {
  const c = await getCouncil((await params).council);
  if (!c) notFound();
  const [apps, cats, s] = await Promise.all([latestApplications({ councilId: c.id, limit: 40 }), categoryCounts(c.id), councilStats(c.id)]);
  const grantRate = s.decided ? Math.round((s.granted / s.decided) * 100) : null;
  const stale = staleSince(c.latest_received, 30);
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { href: '/planning-applications', label: 'Planning applications' }, { label: c.short_name }]} />
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${c.short_name} planning applications`, url: `${siteUrl()}${councilPath(c.slug)}`,
        about: { '@type': 'GovernmentOrganization', name: c.name }, isBasedOn: 'https://data.gov.ie/dataset/planning-application-points' }} />
      <PageHeader eyebrow={c.name} title={`${c.short_name} planning applications`}>
        The latest planning applications lodged with {c.name}, checked against the national dataset every morning. {c.latest_received ? `Most recent application received ${fmtDate(c.latest_received)}.` : 'This council is not currently reporting to the national dataset.'}
      </PageHeader>
      {stale && <Notice kind="warn">{c.name}’s figures in the national dataset are behind (newest application: {c.latest_received ? fmtDate(c.latest_received) : 'none'}). For anything newer, check the council’s own online planning search.</Notice>}
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Last 7 days" value={fmtNum(s.week)} />
        <Stat label="Last 30 days" value={fmtNum(s.month)} />
        <Stat label="Granted (12 months)" value={grantRate === null ? '—' : `${grantRate}%`} hint={s.decided ? `${fmtNum(s.decided)} decisions` : undefined} />
        <Stat label="Median decision time" value={s.median_days ? `${Math.round(s.median_days)} days` : '—'} hint="Receipt to decision, 12 months" />
      </div>
      {cats.length > 0 && (
        <>
          <h2 className="mt-10 text-xl">By type (last 90 days)</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {cats.filter((x) => CATEGORY_BY_SLUG.has(x.category)).map((x) => (
              <Link key={x.category} href={councilCategoryPath(c.slug, x.category)} className="badge badge-navy px-3 py-1.5 text-sm hover:underline">
                {CATEGORY_BY_SLUG.get(x.category)!.plural} · {fmtNum(x.n)}
              </Link>
            ))}
          </div>
        </>
      )}
      <CtaBox title={`Get ${c.short_name} planning alerts`}>Choose the development types, keywords or area you care about. Free for one alert.</CtaBox>
      <div className="flex items-end justify-between"><h2 className="text-xl">Latest applications</h2><Link className="text-sm font-semibold text-navy underline" href={`/search?council=${c.slug}`}>Search all {c.short_name} applications →</Link></div>
      <div className="mt-4"><AppList apps={apps} showCouncil={false} empty={`No recent applications from ${c.name} in the national dataset.`} /></div>
    </div>
  );
}
