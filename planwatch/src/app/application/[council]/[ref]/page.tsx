import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppList, DecisionBadge } from '@/components/AppCard';
import { Breadcrumbs, CtaBox, JsonLd } from '@/components/ui';
import { applicationEvents, getApplication, nearbyApplications } from '@/lib/queries';
import { CATEGORY_BY_SLUG, EVENT_LABEL, daysBetween, shortTitle, submissionDeadline, type EventKind } from '@/lib/planning';
import { appPath, councilCategoryPath, councilPath } from '@/lib/paths';
import { fmtDate, todayIE } from '@/lib/util';
import { SOURCE_DATASET_URL, councilLists, siteUrl } from '@/lib/site';
import { trackApplication } from './actions';

export const revalidate = 21600;
export async function generateStaticParams() { return []; }

type P = { params: Promise<{ council: string; ref: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { council, ref } = await params;
  const a = await getApplication(council, ref);
  if (!a) return { title: 'Planning application not found', robots: { index: false } };
  const deadline = submissionDeadline(a.received_date, a.description)?.date ?? null;
  const open = !a.decision && !a.withdrawn_date && deadline && deadline >= todayIE();
  const lead = a.decision ? `Decision: ${a.decision}` : a.withdrawn_date ? 'Withdrawn' : open ? `Observations by ${fmtDate(deadline)}` : (a.status || 'Planning application');
  return {
    title: { absolute: `${a.app_number}: ${shortTitle(a.description, 38)} – ${a.council_name}` },
    description: `${lead}. ${shortTitle(`${a.description}${a.address ? ` — ${a.address}` : ''}`, 150 - lead.length)}`,
    alternates: { canonical: appPath(council, a.app_number) },
  };
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  if (v === null || v === undefined || v === '' || v === '—') return null;
  return <tr><th className="w-48 py-2 pr-4 text-left align-top text-sm font-semibold text-muted">{k}</th><td className="py-2 text-sm">{v}</td></tr>;
}

export default async function ApplicationPage({ params }: P) {
  const { council, ref } = await params;
  const a = await getApplication(council, ref);
  if (!a) notFound();
  const [events, nearby] = await Promise.all([applicationEvents(a.id), nearbyApplications(a)]);
  const sub = submissionDeadline(a.received_date, a.description);
  const deadline = sub?.date ?? null;
  const today = todayIE();
  const open = !a.decision && !a.withdrawn_date && deadline && deadline >= today;
  const lists = councilLists(council);
  const title = shortTitle(a.description, 110);
  const url = `${siteUrl()}${appPath(council, a.app_number)}`;
  return (
    <div className="container-x py-10">
      <Breadcrumbs items={[{ href: '/', label: 'Home' }, { href: '/planning-applications', label: 'Planning applications' }, { href: councilPath(a.council_slug), label: a.council_name }, { label: `Ref ${a.app_number}` }]} />
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url, dateModified: new Date(a.updated_at).toISOString(),
        about: { '@type': 'Place', name: a.address, address: { '@type': 'PostalAddress', streetAddress: a.address, addressCountry: 'IE', ...(a.eircode ? { postalCode: a.eircode } : {}) },
          ...(a.lat !== null ? { geo: { '@type': 'GeoCoordinates', latitude: a.lat, longitude: a.lng } } : {}) },
        isBasedOn: SOURCE_DATASET_URL, publisher: { '@type': 'Organization', name: 'Planwatch.ie' } }} />
      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <article>
          <p className="eyebrow">{a.council_full_name} · Ref {a.app_number}</p>
          <h1 className="mt-2 text-2xl leading-snug sm:text-3xl">{title} <span className="whitespace-nowrap text-lg font-semibold text-muted">({a.app_number})</span></h1>
          <p className="mt-2 text-lg text-ink-2">{a.address || 'Address not published'}{a.eircode ? ` · ${a.eircode}` : ''}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <DecisionBadge decision={a.decision} withdrawn={!!a.withdrawn_date} />
            {a.categories.filter((c) => CATEGORY_BY_SLUG.has(c)).map((c) => (
              <Link key={c} href={councilCategoryPath(a.council_slug, c)} className="badge badge-muted hover:underline">{CATEGORY_BY_SLUG.get(c)!.label}</Link>
            ))}
          </div>
          <h2 className="mt-8 text-lg">Development description</h2>
          <p className="mt-2 whitespace-pre-line text-ink-2">{a.description || 'No description published.'}</p>
          <h2 className="mt-8 text-lg">Details</h2>
          <table className="mt-2 w-full"><tbody>
            <Row k="Planning authority" v={a.council_full_name} />
            <Row k="Application type" v={a.app_type} />
            <Row k="Status" v={a.status} />
            <Row k="Received" v={fmtDate(a.received_date)} />
            <Row k="Decision due" v={a.decision_due_date ? fmtDate(a.decision_due_date) : null} />
            <Row k="Further information requested" v={a.fi_request_date ? fmtDate(a.fi_request_date) : null} />
            <Row k="Further information received" v={a.fi_received_date ? fmtDate(a.fi_received_date) : null} />
            <Row k="Decision" v={a.decision ? `${a.decision}${a.decision_date ? ` (${fmtDate(a.decision_date)})` : ''}` : null} />
            <Row k="Final grant" v={a.grant_date ? fmtDate(a.grant_date) : null} />
            <Row k="Permission expires" v={a.expiry_date ? fmtDate(a.expiry_date) : null} />
            <Row k="Withdrawn" v={a.withdrawn_date ? fmtDate(a.withdrawn_date) : null} />
            <Row k="Appeal" v={[a.appeal_ref, a.appeal_status, a.appeal_decision, a.appeal_decision_date ? fmtDate(a.appeal_decision_date) : null].filter(Boolean).join(' · ') || null} />
            <Row k="Residential units" v={a.residential_units || null} />
            <Row k="Floor area" v={a.floor_area ? `${a.floor_area} m²` : null} />
            <Row k="Site area" v={a.site_area ? `${a.site_area} ha` : null} />
          </tbody></table>
          {events.length > 0 && (
            <>
              <h2 className="mt-8 text-lg">History on Planwatch</h2>
              <ol className="mt-2 space-y-1 text-sm">
                {events.map((e, i) => <li key={i}><span className="text-muted">{fmtDate(e.created_at)}</span> — {EVENT_LABEL[e.kind as EventKind] ?? e.kind}{e.new_value && e.kind !== 'new' ? `: ${e.new_value}` : ''}</li>)}
              </ol>
            </>
          )}
          {nearby.length > 0 && (
            <>
              <h2 className="mt-10 text-lg">Nearby planning applications</h2>
              <div className="mt-3"><AppList apps={nearby} /></div>
            </>
          )}
        </article>
        <aside className="space-y-4">
          <div className={`card p-5 ${open ? 'border-navy' : ''}`}>
            <p className="font-bold">Observations</p>
            {deadline ? (
              <>
                <p className="mt-1 text-2xl font-extrabold">{fmtDate(deadline)}</p>
                <p className="text-sm text-ink-2">{open ? `About ${daysBetween(today, deadline)} days left (estimate).` : 'The estimated period has ended.'}</p>
                <p className="mt-2 text-xs text-muted">{sub?.weeks === 2
                  ? <>Two weeks from the received date: this looks like an application for small-scale solar (11 kW or less) or a heat pump, which has a two-week period. If it includes other works the period is five weeks, to {fmtDate(sub.fiveWeeks)}. </>
                  : <>Five weeks from the received date. </>}
                  24 Dec–1 Jan is not counted. The site notice and the council’s file are authoritative. <Link className="underline" href="/guides/how-to-object-to-a-planning-application">How to make an observation</Link></p>
              </>
            ) : <p className="mt-1 text-sm text-muted">No received date published.</p>}
          </div>
          {a.link ? <a href={a.link} rel="nofollow noopener" target="_blank" className="btn btn-primary w-full">View the council’s planning file ↗</a>
            : lists && <a href={lists.searchUrl} rel="nofollow noopener" target="_blank" className="btn btn-primary w-full">Search {a.council_name}’s planning files ↗</a>}
          <form action={trackApplication} className="card p-5">
            <input type="hidden" name="application_id" value={a.id} />
            <input type="hidden" name="back" value={appPath(council, a.app_number)} />
            <p className="font-bold">Track this application</p>
            <p className="mt-1 text-sm text-ink-2">Get an email when there is a decision, further-information request or appeal.</p>
            <button className="btn btn-notice mt-3 w-full" type="submit">Track it — free</button>
          </form>
          <p className="text-xs text-muted">Data from the national planning applications dataset{lists ? ` and ${lists.name}` : ''} (CC BY 4.0), first seen {fmtDate(a.first_seen_at)}, last updated {fmtDate(a.updated_at)}. Something wrong, or want this page removed? <Link className="underline" rel="nofollow" prefetch={false} href={`/contact?ref=${encodeURIComponent(`${a.council_name} ${a.app_number}`)}`}>Tell us</Link>.</p>
        </aside>
      </div>
      <CtaBox title={`Alerts for ${a.council_name}`}>Get new applications like this one by email.</CtaBox>
    </div>
  );
}
