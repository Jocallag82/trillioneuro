import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs, PageHeader } from '@/components/ui';
import { GUIDES } from '@/lib/content';

export const metadata: Metadata = {
  title: 'Planning permission guides for Ireland',
  description: 'Plain-English guides to the Irish planning system: objections and observations, decision timelines and finding applications near you.',
  alternates: { canonical: '/guides' },
};

export default function Guides() {
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { label: 'Guides' }]} />
      <PageHeader title="Planning permission guides">Practical answers about the Irish planning system, kept up to date.</PageHeader>
      <ul className="grid gap-4 md:grid-cols-2">
        {GUIDES.map((g) => (
          <li key={g.slug} className="card p-5">
            <Link className="text-lg font-bold text-navy hover:underline" href={`/guides/${g.slug}`}>{g.title}</Link>
            <p className="mt-2 text-sm text-ink-2">{g.description}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
