import Link from 'next/link';
import type { Metadata } from 'next';
import { AppList } from '@/components/AppCard';
import { Breadcrumbs, CtaBox, PageHeader } from '@/components/ui';
import { getCouncils, latestApplications, nationalStats } from '@/lib/queries';
import { CATEGORIES } from '@/lib/planning';
import { categoryPath, councilPath } from '@/lib/paths';
import { fmtDate, fmtNum } from '@/lib/util';

export const revalidate = 3600;
export const metadata: Metadata = {
  title: 'Planning applications in Ireland — every council, updated daily',
  description: 'Browse new planning applications from all Irish councils: Dublin, Cork, Galway, Kildare, Meath and every other county. Updated daily from the national planning dataset.',
  alternates: { canonical: '/planning-applications' },
};

export default async function Index() {
  const [councils, latest, stats] = await Promise.all([getCouncils(), latestApplications({ limit: 20 }), nationalStats()]);
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { label: 'Planning applications' }]} />
      <PageHeader eyebrow="Updated daily" title="Planning applications in Ireland">
        {fmtNum(stats.week)} applications were lodged in the last 7 days and {fmtNum(stats.month)} in the last 30. Choose a council to see its latest applications, decision times and approval rates.
      </PageHeader>
      <h2 className="text-xl">By council</h2>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {councils.map((c) => (
          <li key={c.slug} className="card flex items-center justify-between p-3">
            <Link href={councilPath(c.slug)} className="font-semibold hover:underline">{c.short_name}</Link>
            <span className="text-xs text-muted">{c.app_count ? `${fmtNum(c.app_count)} · latest ${fmtDate(c.latest_received)}` : 'not reporting'}</span>
          </li>
        ))}
      </ul>
      <h2 className="mt-10 text-xl">By type of development</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {CATEGORIES.map((c) => <Link key={c.slug} href={categoryPath(c.slug)} className="badge badge-navy px-3 py-1.5 text-sm hover:underline">{c.plural}</Link>)}
      </div>
      <CtaBox title="Get these in your inbox">Pick your councils and development types once. We email you every new match.</CtaBox>
      <h2 className="text-xl">Latest across Ireland</h2>
      <div className="mt-4"><AppList apps={latest} /></div>
    </div>
  );
}
