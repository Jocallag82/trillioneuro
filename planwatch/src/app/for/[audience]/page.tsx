import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppList } from '@/components/AppCard';
import { Breadcrumbs, CtaBox, PageHeader } from '@/components/ui';
import { AUDIENCES } from '@/lib/content';
import { latestApplications } from '@/lib/queries';
import { CATEGORY_BY_SLUG } from '@/lib/planning';
import { categoryPath } from '@/lib/paths';

export const revalidate = 3600;
export const dynamicParams = false;
export function generateStaticParams() { return AUDIENCES.map((a) => ({ audience: a.slug })); }

type P = { params: Promise<{ audience: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const key = (await params).audience;
  const a = AUDIENCES.find((x) => x.slug === key);
  return a ? { title: a.title, description: a.pitch.slice(0, 160), alternates: { canonical: `/for/${a.slug}` } } : {};
}

export default async function AudiencePage({ params }: P) {
  const key = (await params).audience;
  const a = AUDIENCES.find((x) => x.slug === key);
  if (!a) notFound();
  const sample = a.categories[0] ? await latestApplications({ category: a.categories[0], limit: 5 }) : await latestApplications({ limit: 5 });
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { label: `For ${a.who}` }]} />
      <PageHeader eyebrow={`For ${a.who}`} title={a.h1}>{a.pitch}</PageHeader>
      <ul className="grid gap-3 sm:grid-cols-2">{a.bullets.map((b) => <li key={b} className="card p-4 font-semibold">✓ {b}</li>)}</ul>
      {a.categories.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">{a.categories.map((c) => <Link key={c} href={categoryPath(c)} className="badge badge-navy px-3 py-1.5 text-sm hover:underline">{CATEGORY_BY_SLUG.get(c)?.plural}</Link>)}</div>
      )}
      <CtaBox title="Try it free" cta="Create a free alert">One alert free, forever. Pro is €19/month for 10 alerts, daily digests and CSV export.</CtaBox>
      <h2 className="text-xl">Recent examples</h2>
      <div className="mt-4"><AppList apps={sample} /></div>
    </div>
  );
}
