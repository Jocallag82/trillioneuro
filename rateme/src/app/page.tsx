import Link from 'next/link';
import type { Metadata } from 'next';
import { SearchForm } from '@/components/SearchForm';
import { CategoryIcon } from '@/components/CategoryIcon';
import { BusinessCard } from '@/components/BusinessCard';
import { Faq } from '@/components/Faq';
import { MembershipCard } from '@/components/MembershipCard';
import { ProfilePreview, QrCardPreview, DashboardPreview, SampleTag } from '@/components/ProductShowcase';
import { HeroStage } from '@/components/wow/HeroStage';
import { RateDemo } from '@/components/wow/RateDemo';
import { Kinetic } from '@/components/wow/Kinetic';
import { ScanStory } from '@/components/wow/ScanStory';
import { Sparkles } from '@/components/wow/Sparkles';
import { WowEffects } from '@/components/wow/WowEffects';
import { getCategories, getCounties, topLevel, type Category } from '@/lib/catalog';
import { recentlyReviewed, platformCounts } from '@/lib/businesses';
import { publicPlan } from '@/lib/membership';
import { formatEuro } from '@/lib/format';
import './wow.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { alternates: { canonical: '/' } };

/** Endless scrolling row. Only the first copy is exposed to keyboards and screen readers; the rest exist to fill the loop. */
function Marquee({ cats, small = false, reverse = false }: { cats: Category[]; small?: boolean; reverse?: boolean }) {
  return (
    <div className={`marq${reverse ? ' marq-rev' : ''}`}>
      <div className="marq-track">
        {[0, 1, 2, 3].map((n) => (
          <ul key={n} className="marq-set" {...(n ? { inert: true, 'aria-hidden': true } : {})}>
            {cats.map((c) => (
              <li key={c.id}>
                <Link href={`/categories/${c.slug}`} className={`chip${small ? ' chip-s' : ''}`}>
                  {!small && <span className="ic"><CategoryIcon slug={c.slug} size={22} /></span>}
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

const TRUST = [
  ['No paying to look better', 'Membership never changes a rating, the order of reviews or whether a review is shown.'],
  ['Disputes settled automatically', 'If a business questions a review, the reviewer is asked to reconfirm it. Reviews people stand behind stay; unconfirmed ones are removed.'],
  ['No review gating', 'Every customer gets the same form. Happy and unhappy customers are never routed differently.'],
  ['Honest labels', 'We don’t claim a review is a “verified purchase”. Reviewers declare it’s their own genuine experience.'],
  ['Checks before publishing', 'Email confirmation, rate limits and rating-blind automated checks block spam, abuse and conflicts of interest.'],
  ['Scores need real data', 'We only show a score once real customers have rated a business. No invented numbers.'],
];

export default async function Home() {
  const [cats, counties, recent, counts, plan] = await Promise.all([getCategories(), getCounties(), recentlyReviewed(6), platformCounts(), publicPlan()]);
  const tops = topLevel(cats);
  const subs = cats.filter((c) => c.parent_id !== null);

  return (
    <>
      <WowEffects />

      {/* ───────── Hero ───────── */}
      <section className="hero" data-hero data-spot aria-label="Find a business">
        <HeroStage />
        <div className="container-x hero-inner">
          <Kinetic as="h1" text="Choose Irish businesses with confidence." className="hero-h" />
          <p className="hero-sub rise">
            Discover local businesses, share your own experience and help people choose well. Ratings come from customers who say
            they used the business, collected fairly and published under rules we show you.
          </p>
          <RateDemo />
          <div className="hero-search"><SearchForm /></div>
          <p className="hero-foot">
            Free for customers. No account needed to start a rating.{' '}
            <Link href="/how-it-works">How ratings work</Link>
          </p>
          <p className="hero-biz">
            <span>Own a business?</span>
            <Link href="#product">See what members get</Link>
            <Link href="/dashboard/claim">Claim your listing</Link>
          </p>
        </div>
        <div className="hero-horizon" aria-hidden="true" />
      </section>

      {/* ───────── Categories ───────── */}
      <section className="cats" aria-labelledby="cats">
        <div className="container-x flex items-end justify-between gap-4" data-reveal="up">
          <h2 id="cats" className="text-2xl font-semibold sm:text-3xl">Browse by category</h2>
          <Link href="/categories" className="text-sm font-semibold text-sea hover:underline">All categories</Link>
        </div>
        <Marquee cats={tops} />
        {subs.length > 0 && <Marquee cats={subs} small reverse />}
      </section>

      {/* ───────── Recently rated ───────── */}
      <section className="container-x home-section" aria-labelledby="recent">
        <h2 id="recent" className="text-2xl font-semibold sm:text-3xl" data-reveal="up">Recently rated</h2>
        {recent.length ? (
          <ul className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {recent.map((b, i) => <li key={b.id} data-reveal="up" style={{ '--rd': i } as React.CSSProperties}><BusinessCard b={b} /></li>)}
          </ul>
        ) : (
          <div className="card mt-6 grid gap-6 border-dashed p-6 sm:grid-cols-[1.4fr_1fr] sm:p-8" data-reveal="zoom">
            <div>
              <p className="display text-2xl">RateMe.ie is new, and we won’t pretend otherwise.</p>
              <p className="mt-2 max-w-xl text-ink-2">
                You won’t find invented reviews or padded numbers here. Every rating you see will come from a real person’s
                submission. Know a business you’d like to rate? Add it and be one of the first.
              </p>
            </div>
            <div className="flex flex-col justify-center gap-2 sm:items-end">
              <Link href="/add-business" className="btn btn-primary mag" data-magnet>Suggest a business to rate</Link>
              <Link href="/for-business" className="btn btn-ghost">I own a business</Link>
            </div>
          </div>
        )}
        {counts.businesses >= 25 && (
          <p className="mt-4 text-sm text-muted">{counts.businesses.toLocaleString('en-IE')} businesses listed · {counts.reviews.toLocaleString('en-IE')} published reviews</p>
        )}
      </section>

      {/* ───────── Scan → rate → publish ───────── */}
      <div className="mt-20"><ScanStory /></div>

      {/* ───────── Numbers ───────── */}
      <section className="container-x stats" aria-label="RateMe.ie in numbers">
        <div className="stats-grid">
          {counties.length > 0 && (
            <div className="stat" data-reveal="up" style={{ '--rd': 0 } as React.CSSProperties}>
              <b className="stat-n" data-count={counties.length}>{counties.length}</b>
              <p className="stat-l">counties to search across</p>
            </div>
          )}
          {cats.length > 0 && (
            <div className="stat" data-reveal="up" style={{ '--rd': 1 } as React.CSSProperties}>
              <b className="stat-n" data-count={cats.length}>{cats.length}</b>
              <p className="stat-l">categories and services to browse</p>
            </div>
          )}
          <div className="stat" data-reveal="up" style={{ '--rd': 2 } as React.CSSProperties}>
            <b className="stat-n">€0</b>
            <p className="stat-l">for customers to rate, always</p>
          </div>
          <div className="stat" data-reveal="up" style={{ '--rd': 3 } as React.CSSProperties}>
            <b className="stat-n">0</b>
            <p className="stat-l">ways to pay for a better rating</p>
          </div>
        </div>
      </section>

      {/* ───────── Trust rules ───────── */}
      <section className="container-x mt-24" aria-labelledby="trust">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div data-reveal="left">
            <h2 id="trust" className="text-3xl font-semibold sm:text-5xl sm:leading-[1.05]">Fair to customers. Fair to businesses.</h2>
            <p className="mt-4 text-lg text-ink-2">
              Businesses pay for membership tools, not for better ratings. These rules apply to every business, whether it pays or not.
            </p>
            <Link href="/review-policy" className="btn btn-ghost mt-6">Read the full review policy</Link>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {TRUST.map(([t, d], i) => (
              <li key={t} data-reveal="up" style={{ '--rd': i } as React.CSSProperties}>
                <div className="tilt-wrap">
                  <div className="card tilt p-5" data-tilt>
                    <svg className="tick" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" /><path d="m7.5 12.5 3 3 6-7" /></svg>
                    <p className="font-semibold">{t}</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{d}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ───────── For businesses ───────── */}
      <section className="biz mt-28" aria-labelledby="product" data-spot>
        <div className="container-x">
          <h2 id="product" className="biz-h" data-reveal="wipe">One membership. Your profile, QR card and dashboard.</h2>
          <p className="biz-p" data-reveal="up">Everything your business needs to earn trust, from a public profile to a QR card for the counter and a dashboard that shows what your customers say.</p>

          <ul className="fan" data-parallax>
            {[
              { cls: 'fan-a', t: 'Public business profile', d: 'Your identity, location and contact details, your genuine rating once customers have rated you, and every published review with your public replies.', node: <ProfilePreview />, bd: '0s' },
              { cls: 'fan-b', t: 'QR review card', d: 'One permanent QR code for the counter, invoices and the van. Download PNG or SVG, or print ready-made review cards and posters.', node: <div className="scanbox"><QrCardPreview /></div>, bd: '-2.3s' },
              { cls: 'fan-c', t: 'Business dashboard', d: 'See published reviews, your rating distribution and measured profile views, QR scans and review forms opened. Reply or dispute from one place.', node: <DashboardPreview />, bd: '-4.6s' },
            ].map((it, i) => (
              <li key={it.t} data-reveal="up" style={{ '--rd': i } as React.CSSProperties}>
                <div className={`fan-item ${it.cls}`}>
                  <div className="bob" style={{ '--bd': it.bd } as React.CSSProperties}>
                    <div className="fan-card" inert>{it.node}</div>
                    <h3 className="fan-t">{it.t}</h3>
                    <p className="fan-d">{it.d}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="biz-note flex flex-wrap items-center gap-3"><SampleTag>Previews use sample data</SampleTag> The business, reviews, ratings and activity numbers shown are invented samples, not real results.</p>

          <div className="biz-lower">
            <div data-reveal="left">
              <p className="biz-p" style={{ marginTop: 0 }}>
                Put your QR code on the counter, an invoice or the back of the van. Customers scan, rate in about a minute and
                their published review appears on your profile, helping the next customer choose you.
                {plan ? ` All for ${formatEuro(plan.amount_cents)} a year.` : ''}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/dashboard/claim" className="btn btn-light mag text-base" data-magnet>Claim your business</Link>
                <Link href="/for-business" className="btn btn-line mag text-base" data-magnet>How membership works</Link>
              </div>
            </div>
            <div data-reveal="right" className="text-ink"><MembershipCard plan={plan} /></div>
          </div>
        </div>
      </section>

      {/* ───────── Closing call to action ───────── */}
      <section className="cta" aria-labelledby="cta-h">
        <Sparkles />
        <div className="container-x relative">
          <h2 id="cta-h" className="cta-h" data-reveal="wipe">Rate a business you’ve used.</h2>
          <p className="cta-p" data-reveal="up">It takes about a minute. Free for customers, and no account needed to start.</p>
          <div className="mt-9 flex flex-wrap gap-3" data-reveal="up" style={{ '--rd': 2 } as React.CSSProperties}>
            <Link href="/search" className="btn btn-ink-2 mag" data-magnet>Find a business</Link>
            <Link href="/for-business" className="btn btn-ghost-2 mag" data-magnet>List your business</Link>
          </div>
        </div>
      </section>

      {/* ───────── FAQ ───────── */}
      <section className="container-x mt-24" aria-labelledby="faq">
        <h2 id="faq" className="text-3xl font-semibold" data-reveal="up">Questions people ask</h2>
        <div className="mt-6">
          <Faq items={[
            { q: 'Do I have to pay to leave a rating?', a: 'No. Rating a business is free and always will be. Only businesses pay, and only for membership tools.' },
            { q: 'Will my email address be shown?', a: 'Never. We use it to confirm your review is genuine and to let you manage it later. Only the display name you choose is shown.' },
            { q: 'Are the reviews verified purchases?', a: 'No, and we don’t claim they are. Reviewers declare that they personally used the business. We confirm their email and run automated and human checks, but we can’t independently verify every transaction.' },
            { q: 'Can a business remove a bad review?', a: <>Not directly. A business can reply publicly or dispute a review. A dispute automatically asks the reviewer to reconfirm it: if they stand by it, it stays; if they don’t respond within 14 days, it’s removed. The same applies to good and bad reviews. <Link className="text-sea underline" href="/review-policy">Review policy</Link></> },
            { q: 'Does paying for membership improve a business’s rating?', a: 'No. Ratings are calculated the same way for every business from published reviews only. Membership is clearly labelled.' },
            { q: 'My business is listed but I didn’t add it. What can I do?', a: <>Customers can suggest businesses so they can rate them. You can <Link className="text-sea underline" href="/dashboard/claim">claim the listing</Link>, verify you’re the owner and keep its details accurate, or <Link className="text-sea underline" href="/contact">contact us</Link> if something is wrong.</> },
          ]} />
        </div>
      </section>
    </>
  );
}
