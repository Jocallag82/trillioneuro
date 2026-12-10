import Link from 'next/link';
import type { Metadata } from 'next';
import { AppList } from '@/components/AppCard';
import { PageHeader } from '@/components/ui';
import { getCouncils, searchApplications } from '@/lib/queries';
import { CATEGORIES, CATEGORY_BY_SLUG } from '@/lib/planning';
import { ipRateLimit } from '@/lib/security';
import { fmtNum } from '@/lib/util';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Search planning applications in Ireland', robots: { index: false, follow: true }, alternates: { canonical: '/search' } };

type SP = { q?: string; council?: string; category?: string; decided?: string; page?: string };

export default async function Search({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const councils = await getCouncils();
  const council = councils.find((c) => c.slug === sp.council);
  const category = sp.category && CATEGORY_BY_SLUG.has(sp.category) ? sp.category : undefined;
  const decided = (['granted', 'refused', 'pending'] as const).find((d) => d === sp.decided);
  const page = Math.max(1, Math.min(200, Number(sp.page) || 1));
  const allowed = await ipRateLimit('search', 120, 600);
  const res = allowed ? await searchApplications({ q: sp.q, councilId: council?.id, category, decided, page, pageSize: 25 }) : { rows: [], total: 0 };
  const qs = (p: number) => `/search?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(council ? { council: council.slug } : {}), ...(category ? { category } : {}), ...(decided ? { decided } : {}), page: String(p) })}`;
  return (
    <div className="container-x py-10">
      <PageHeader title="Search planning applications">Full-text search across descriptions and addresses, nationwide.</PageHeader>
      <form className="card grid gap-3 p-4 md:grid-cols-[2fr_1fr_1fr_1fr_auto]" role="search">
        <label className="field"><span className="label">Keywords, address or reference</span><input name="q" defaultValue={sp.q} className="input" maxLength={120} placeholder="e.g. solar farm, Strandhill, 24/1234" /></label>
        <label className="field"><span className="label">Council</span><select name="council" defaultValue={council?.slug ?? ''} className="select"><option value="">All councils</option>{councils.map((c) => <option key={c.slug} value={c.slug}>{c.short_name}</option>)}</select></label>
        <label className="field"><span className="label">Type</span><select name="category" defaultValue={category ?? ''} className="select"><option value="">All types</option>{CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.plural}</option>)}</select></label>
        <label className="field"><span className="label">Decision</span><select name="decided" defaultValue={decided ?? ''} className="select"><option value="">Any</option><option value="pending">Awaiting decision</option><option value="granted">Granted</option><option value="refused">Refused</option></select></label>
        <div className="flex items-end"><button className="btn btn-primary w-full" type="submit">Search</button></div>
      </form>
      {!allowed && <p className="notice notice-warn mt-6">You’re searching very quickly. Please wait a few minutes.</p>}
      <p className="mt-6 text-sm text-muted">{fmtNum(res.total)}{res.total >= 10000 ? '+' : ''} applications{page > 1 ? ` · page ${page}` : ''}</p>
      <div className="mt-3"><AppList apps={res.rows} empty="No applications match. Try fewer words or another council." /></div>
      <nav className="mt-6 flex justify-between" aria-label="Pagination">
        {page > 1 ? <Link className="btn btn-ghost btn-sm" href={qs(page - 1)} rel="prev">← Newer</Link> : <span />}
        {page * 25 < res.total && page < 200 ? <Link className="btn btn-ghost btn-sm" href={qs(page + 1)} rel="next">Older →</Link> : <span />}
      </nav>
      <div className="site-notice mt-10 p-5"><p className="font-extrabold">Save this search as an alert</p><p className="mt-1 text-sm">Get new matches by email instead of checking back.</p><Link href="/dashboard/alerts/new" className="btn btn-primary mt-3">Create alert</Link></div>
    </div>
  );
}
