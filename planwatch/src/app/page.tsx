import Link from 'next/link';
import type { Metadata } from 'next';
import { AppList } from '@/components/AppCard';
import { JsonLd, Stat } from '@/components/ui';
import { latestApplications, nationalStats } from '@/lib/queries';
import { AUDIENCES } from '@/lib/content';
import { CATEGORIES } from '@/lib/planning';
import { categoryPath } from '@/lib/paths';
import { BRAND, siteUrl } from '@/lib/site';
import { fmtNum, fmtDate } from '@/lib/util';

export const metadata: Metadata = { alternates: { canonical: '/' } };

export const revalidate = 3600;

const FAQ = [
  ['Where does the data come from?', 'From the national planning applications dataset published daily by the Department of Housing, Local Government and Heritage under a Creative Commons Attribution licence, covering the planning authorities that report to it, and from Dublin City Council’s weekly planning lists, which keep Dublin City current. Each application links to the council’s own planning file or search.'],
  ['How quickly do I hear about a new application?', 'Paid plans get a digest every morning with everything published since the day before. Free alerts are sent every Monday.'],
  ['Is it really free?', 'Yes — one alert (one area or set of filters), a weekly digest and tracking of three applications cost nothing. Upgrade when you need more.'],
  ['Do you show applicants’ names?', 'No. We never collect or publish applicant names or addresses. We show the development description and site address as published by the council.'],
  ['Can I cancel any time?', 'Yes. Monthly plans can be cancelled at any time from your billing page and run until the end of the paid period.'],
];

export default async function Home() {
  const [stats, latest] = await Promise.all([nationalStats(), latestApplications({ limit: 6 })]);
  return (
    <>
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'WebSite', name: BRAND, url: siteUrl(),
        potentialAction: { '@type': 'SearchAction', target: `${siteUrl()}/search?q={search_term_string}`, 'query-input': 'required name=search_term_string' } }} />
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }} />
      <section className="hero-grid border-b border-line">
        <div className="container-x grid items-center gap-10 py-14 lg:grid-cols-[1.25fr_1fr] lg:py-20">
          <div>
            <p className="eyebrow">Ireland · all 31 planning authorities</p>
            <h1 className="mt-3 text-4xl leading-tight sm:text-5xl">Every new planning application in Ireland, in your inbox the morning it’s published.</h1>
            <p className="mt-5 max-w-xl text-lg text-ink-2">Alerts by county, development type, keyword or distance from your door. Leads for builders, architects and installers — and peace of mind for neighbours.</p>
            <form action="/search" className="mt-7 flex max-w-xl gap-2" role="search">
              <label htmlFor="hero-q" className="sr-only">Search planning applications</label>
              <input id="hero-q" name="q" className="input" placeholder="Search: “solar”, “Strandhill”, “24/1234”…" />
              <button className="btn btn-primary" type="submit">Search</button>
            </form>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/register" className="btn btn-notice">Create a free alert</Link>
              <Link href="/pricing" className="btn btn-ghost">See plans</Link>
            </div>
          </div>
          <div className="site-notice rotate-1 p-6">
            <p className="text-sm font-extrabold uppercase tracking-widest">Planning notice</p>
            <p className="mt-2 text-2xl font-extrabold">{fmtNum(stats.week)} new applications</p>
            <p className="font-semibold">lodged across Ireland in the last 7 days</p>
            <ul className="mt-4 space-y-1 text-sm">
              <li>{fmtNum(stats.month)} in the last 30 days</li>
              <li>{fmtNum(stats.total)} applications on record</li>
              <li>Latest received: {fmtDate(stats.newest)}</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="container-x py-14">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-2xl sm:text-3xl">Just lodged</h2>
          <Link href="/planning-applications" className="text-sm font-semibold text-navy underline">Browse by council →</Link>
        </div>
        <div className="mt-6"><AppList apps={latest} empty="Applications appear here after the first daily sync." /></div>
      </section>

      <section className="border-y border-line bg-white">
        <div className="container-x grid gap-6 py-14 md:grid-cols-3">
          {[
            ['1. Tell us what to watch', 'Pick councils, development types (extensions, new homes, solar, farm buildings…), keywords, or a radius around an address.'],
            ['2. We check every morning', 'Each day we sync the national planning dataset, detect new applications and decisions, and match them to your alerts.'],
            ['3. Act first', 'Get a clean digest with the description, address, reference, council link and estimated observation deadline.'],
          ].map(([t, d]) => <div key={t}><h3 className="text-lg font-bold">{t}</h3><p className="mt-2 text-ink-2">{d}</p></div>)}
        </div>
      </section>

      <section className="container-x py-14">
        <h2 className="text-2xl sm:text-3xl">Built for the people who act on planning</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {AUDIENCES.map((a) => (
            <li key={a.slug} className="card p-5"><Link href={`/for/${a.slug}`} className="font-bold hover:underline">{a.h1}</Link><p className="mt-2 text-sm text-ink-2">For {a.who}.</p></li>
          ))}
        </ul>
        <h2 className="mt-14 text-2xl">Browse by development type</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => <Link key={c.slug} href={categoryPath(c.slug)} className="badge badge-navy px-3 py-1.5 text-sm hover:underline">{c.plural}</Link>)}
        </div>
      </section>

      <section className="container-x grid gap-4 pb-4 sm:grid-cols-3">
        <Stat label="Planning authorities covered" value={stats.councils || 31} hint="Coverage depends on councils reporting to the national dataset" />
        <Stat label="Updated" value="Daily" hint="Synced every morning" />
        <Stat label="Free plan" value="€0" hint="1 alert, weekly digest" />
      </section>

      <section className="container-x py-14">
        <h2 className="text-2xl sm:text-3xl">Questions</h2>
        <dl className="mt-6 grid gap-4 md:grid-cols-2">
          {FAQ.map(([q, a]) => <div key={q} className="card p-5"><dt className="font-bold">{q}</dt><dd className="mt-2 text-ink-2">{a}</dd></div>)}
        </dl>
      </section>
    </>
  );
}
