// Integration tests against the local test database: alert matching → digests → tracking
// updates → unsubscribe, plus plan entitlement. Email goes to the outbox only (no provider key).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb, testSql } from './db';
import { runMatching } from '@/lib/alerts';
import { sendDigests, sendTrackingUpdates, isWeeklyDay } from '@/lib/digest';
import { removeRecipient, unsubscribeUser } from '@/lib/unsubscribe';
import { sql as appSql } from '@/lib/db';

const sql = testSql();
const MON = new Date('2026-12-07T05:40:00Z');
const TUE = new Date('2026-12-08T05:40:00Z');
const WED = new Date('2026-12-09T05:40:00Z');
const NEXT_MON = new Date('2026-12-14T05:40:00Z');

let seq = 0;
async function council(slug: string): Promise<number> {
  const [c] = await sql<{ id: number }[]>`
    insert into councils (name, slug, short_name, county) values (${slug + ' Council'}, ${slug}, ${slug}, ${slug})
    on conflict (slug) do update set name = excluded.name returning id`;
  return c.id;
}
type AppOpts = { council: number; description: string; categories?: string[]; received?: string; firstSeen?: string; lat?: number; lng?: number; hidden?: boolean };
async function app(o: AppOpts): Promise<string> {
  const [r] = await sql<{ id: string }[]>`
    insert into applications (council_id, app_number, description, address, categories, received_date, first_seen_at, lat, lng, hidden_at, content_hash)
    values (${o.council}, ${'T' + ++seq}, ${o.description}, ${'1 Main Street'}, ${sql.array(o.categories ?? [])}::text[], ${o.received ?? '2026-12-02'},
            ${o.firstSeen ?? '2026-12-05T10:00:00Z'}, ${o.lat ?? null}, ${o.lng ?? null}, ${o.hidden ? new Date() : null}, ${'h' + seq})
    returning id::text`;
  return r.id;
}
async function user(email: string, opts: { verified?: boolean; plan?: 'pro' | 'business' } = {}) {
  const [u] = await sql<{ id: string; digest_unsub_token: string }[]>`
    insert into users (email, password_hash, display_name, email_verified_at)
    values (${email}, 'x', ${email.split('@')[0]}, ${opts.verified === false ? null : new Date()}) returning id::text, digest_unsub_token`;
  if (opts.plan) await sql`insert into subscriptions (user_id, plan_code, status, stripe_subscription_id) values (${u.id}, ${opts.plan}, 'active', ${'sub_' + u.id})`;
  return u;
}
type AlertOpts = { name: string; councils?: number[]; categories?: string[]; keywords?: string[]; exclude?: string[]; frequency?: 'daily' | 'weekly';
  decisions?: boolean; recipients?: string[]; lat?: number; lng?: number; radius?: number; since?: string; created?: string };
async function alert(userId: string, o: AlertOpts): Promise<string> {
  const [a] = await sql<{ id: string }[]>`
    insert into alerts (user_id, name, council_ids, categories, keywords, exclude_keywords, frequency, include_decisions, recipients,
                        center_lat, center_lng, radius_km, matched_through, created_at)
    values (${userId}, ${o.name}, ${sql.array(o.councils ?? [])}::smallint[], ${sql.array(o.categories ?? [])}::text[],
            ${sql.array(o.keywords ?? [])}::text[], ${sql.array(o.exclude ?? [])}::text[], ${o.frequency ?? 'weekly'}, ${o.decisions ?? false},
            ${sql.array(o.recipients ?? [])}::text[], ${o.lat ?? null}, ${o.lng ?? null}, ${o.radius ?? null},
            ${o.since ?? '2026-12-01T00:00:00Z'}, ${o.created ?? '2026-11-01T00:00:00Z'})
    returning id::text`;
  return a.id;
}
const matchesFor = (alertId: string) => sql<{ application_id: string; reason: string; sent: boolean }[]>`
  select application_id::text, reason, sent_at is not null sent from alert_matches where alert_id = ${alertId} order by application_id, reason`;
const outbox = (to: string, template?: string) => sql<{ subject: string; body_text: string; template: string }[]>`
  select subject, body_text, template from email_outbox where to_email = ${to} ${template ? sql`and template = ${template}` : sql``} order by id`;

const ids: Record<string, string> = {};
let free: { id: string; digest_unsub_token: string };
let pro: { id: string; digest_unsub_token: string };

beforeAll(async () => {
  await resetDb();
  const sligo = await council('sligo');
  const galway = await council('galway-county');
  free = await user('free@example.com');
  pro = await user('pro@example.com', { plan: 'pro' });
  const unverified = await user('unverified@example.com', { verified: false });

  ids.freeAlert = await alert(free.id, { name: 'Sligo extensions', councils: [sligo], categories: ['extensions'] });
  ids.solar = await alert(pro.id, { name: 'Solar', keywords: ['solar'], exclude: ['battery'], frequency: 'daily', decisions: true, recipients: ['partner@example.com'] });
  ids.radius = await alert(pro.id, { name: 'Near the office', lat: 53.27, lng: -9.05, radius: 2, frequency: 'daily', created: '2026-11-02T00:00:00Z' });
  ids.unverified = await alert(unverified.id, { name: 'Everything' });

  ids.ext = await app({ council: sligo, description: 'Extension to rear of dwelling', categories: ['extensions'] });
  ids.solarApp = await app({ council: galway, description: 'Installation of solar panels on roof', categories: ['renewable-energy'], lat: 53.28, lng: -9.06 });
  ids.battery = await app({ council: galway, description: 'Solar farm with battery storage', categories: ['renewable-energy'], lat: 53.5, lng: -9.0 });
  ids.stale = await app({ council: sligo, description: 'Extension to side', categories: ['extensions'], received: '2026-04-01' });
  ids.hidden = await app({ council: sligo, description: 'Extension to front', categories: ['extensions'], hidden: true });
  ids.old = await app({ council: sligo, description: 'Extension over garage', categories: ['extensions'], firstSeen: '2026-11-20T10:00:00Z' });
});
afterAll(async () => { await sql.end(); await appSql.end(); });

describe('alert matching', () => {
  it('matches fresh, visible applications against each alert and advances matched_through', async () => {
    const r = await runMatching(sql as never, MON);
    expect(r).toMatchObject({ alerts: 3, matched: 3, decisions: 0 }); // unverified user's alert is not run
    expect(await matchesFor(ids.freeAlert)).toEqual([{ application_id: ids.ext, reason: 'new', sent: false }]);
    expect(await matchesFor(ids.solar)).toEqual([{ application_id: ids.solarApp, reason: 'new', sent: false }]); // battery excluded
    expect(await matchesFor(ids.radius)).toEqual([{ application_id: ids.solarApp, reason: 'new', sent: false }]); // 1.3 km, not 25 km
    expect(await matchesFor(ids.unverified)).toEqual([]);
    const [{ n }] = await sql`select count(*)::int n from alerts where matched_through = ${MON}`;
    expect(n).toBe(3);
  });

  it('is idempotent for the same window', async () => {
    const r = await runMatching(sql as never, MON);
    expect(r.matched).toBe(0);
  });

  it('sends decisions only to alerts that ask for them', async () => {
    await sql`insert into application_events (application_id, kind, new_value, created_at) values (${ids.solarApp}, 'decision', 'Grant permission', '2026-12-08T03:00:00Z')`;
    await sql`update applications set decision = 'Grant permission' where id = ${ids.solarApp}`;
    const r = await runMatching(sql as never, TUE);
    expect(r).toMatchObject({ matched: 1, decisions: 1 });
    expect((await matchesFor(ids.solar)).map((m) => m.reason)).toEqual(['decision', 'new']);
    expect(await matchesFor(ids.radius)).toHaveLength(1);
  });

  it('pauses alerts beyond the plan allowance (e.g. after a downgrade), keeping the oldest', async () => {
    const kerry = await council('kerry');
    const down = await user('downgraded@example.com');
    const first = await alert(down.id, { name: 'First', councils: [kerry], since: '2026-12-08T06:00:00Z', created: '2026-10-01T00:00:00Z' });
    const second = await alert(down.id, { name: 'Second', councils: [kerry], since: '2026-12-08T06:00:00Z', created: '2026-10-02T00:00:00Z', recipients: ['old-cc@example.com'] });
    ids.down = down.id;
    ids.kerryApp = await app({ council: kerry, description: 'New dwelling house and septic tank', categories: ['new-homes'], firstSeen: '2026-12-09T01:00:00Z', received: '2026-12-07' });
    await runMatching(sql as never, WED);
    expect(await matchesFor(first)).toHaveLength(1);
    expect(await matchesFor(second)).toHaveLength(0); // free plan: 1 alert
  });
});

describe('digests', () => {
  it('knows Monday in Irish time', () => {
    expect(isWeeklyDay(MON)).toBe(true);
    expect(isWeeklyDay(TUE)).toBe(false);
  });

  it('sends daily digests only to paid plans on weekdays, with extra recipients per alert', async () => {
    const r = await sendDigests(TUE);
    expect(r.users).toBe(1);
    const [mail] = await outbox('pro@example.com', 'digest');
    expect(mail.subject).toBe('3 new planning matches');
    expect(mail.body_text).toContain('DECISION: Grant permission');
    expect(mail.body_text).toContain('/application/galway-county/t2?utm_source=digest');
    expect(mail.body_text).toContain(`/unsubscribe?u=${pro.id}&t=${pro.digest_unsub_token}`);
    expect(mail.body_text).toMatch(/Observations by ~/);
    const cc = await outbox('partner@example.com');
    expect(cc).toHaveLength(1);
    expect(cc[0].template).toBe('digest_cc');
    expect(cc[0].subject).toBe('2 new planning matches · Solar'); // only the alert that lists them
    // The CC recipient gets their own signed opt-out, never the owner's unsubscribe token.
    expect(cc[0].body_text).not.toContain(pro.digest_unsub_token);
    const token = cc[0].body_text.match(/\/unsubscribe\?u=[0-9a-f-]+&r=partner%40example\.com&t=([0-9a-f]{64})/)?.[1];
    expect(token).toBeTruthy();
    expect(await removeRecipient(pro.id, 'partner@example.com', 'f'.repeat(64))).toBe(false);
    expect(await removeRecipient(free.id, 'partner@example.com', token!)).toBe(false);
    expect(await removeRecipient(pro.id, 'partner@example.com', token!)).toBe(true);
    const [{ recipients }] = await sql`select recipients from alerts where id = ${ids.solar}`;
    expect(recipients).toEqual([]);
    const [{ active }] = await sql`select count(*)::int active from alerts where user_id = ${pro.id} and active`;
    expect(active).toBe(2); // the owner's alerts keep running
    expect(await outbox('free@example.com')).toHaveLength(0); // weekly plan waits for Monday
    expect((await matchesFor(ids.solar)).every((m) => m.sent)).toBe(true);
  });

  it('sends weekly digests on Monday and never repeats a match', async () => {
    const r = await sendDigests(NEXT_MON);
    expect(r.users).toBe(2); // free + downgraded
    const [mail] = await outbox('free@example.com', 'digest');
    expect(mail.subject).toBe('1 new planning match · Sligo extensions');
    expect(mail.body_text).toContain('Extension to rear of dwelling');
    expect(await outbox('old-cc@example.com')).toHaveLength(0); // recipients capped by the current plan (free: 0)
    expect((await sendDigests(NEXT_MON)).items).toBe(0);
    expect(await outbox('pro@example.com', 'digest')).toHaveLength(1);
  });
});

describe('tracked applications', () => {
  it('emails each new event once and skips "new" events', async () => {
    await sql`insert into tracked_applications (user_id, application_id) values (${pro.id}, ${ids.ext})`;
    await sql`insert into application_events (application_id, kind, created_at) values (${ids.ext}, 'new', now())`;
    await sql`insert into application_events (application_id, kind, new_value, created_at) values (${ids.ext}, 'further_info', 'Further information requested', now())`;
    const r = await sendTrackingUpdates();
    expect(r).toEqual({ users: 1, events: 1 });
    const [mail] = await outbox('pro@example.com', 'tracking');
    expect(mail.subject).toBe('Update on planning application T1');
    expect(mail.body_text).toContain('Further information requested');
    expect(await sendTrackingUpdates()).toEqual({ users: 0, events: 0 });
  });
});

describe('unsubscribe', () => {
  it('rejects bad tokens and pauses everything with the right one', async () => {
    expect(await unsubscribeUser(pro.id, 'nope')).toBe(false);
    expect(await unsubscribeUser(pro.id, 'a'.repeat(32))).toBe(false);
    expect(await unsubscribeUser('not-a-uuid', pro.digest_unsub_token)).toBe(false);
    expect(await unsubscribeUser(pro.id, pro.digest_unsub_token)).toBe(true);
    const [{ active }] = await sql`select count(*)::int active from alerts where user_id = ${pro.id} and active`;
    const [{ tracked }] = await sql`select count(*)::int tracked from tracked_applications where user_id = ${pro.id}`;
    expect({ active, tracked }).toEqual({ active: 0, tracked: 0 });
  });
});

describe('effective_plan', () => {
  const plan = async (id: string) => (await sql<{ p: string }[]>`select effective_plan(${id}) p`)[0].p;
  it('grants access only while a subscription is in good standing', async () => {
    const u = await user('plans@example.com');
    expect(await plan(u.id)).toBe('free');
    const [s] = await sql<{ id: string }[]>`insert into subscriptions (user_id, plan_code, status, current_period_end) values (${u.id}, 'business', 'active', now() + interval '20 days') returning id::text`;
    expect(await plan(u.id)).toBe('business');
    await sql`update subscriptions set status = 'past_due', payment_failed_at = now() - interval '3 days' where id = ${s.id}`;
    expect(await plan(u.id)).toBe('business'); // grace period
    await sql`update subscriptions set payment_failed_at = now() - interval '15 days' where id = ${s.id}`;
    expect(await plan(u.id)).toBe('free');
    await sql`update subscriptions set status = 'active', payment_failed_at = null, refunded_at = now() where id = ${s.id}`;
    expect(await plan(u.id)).toBe('free');
    await sql`update subscriptions set refunded_at = null, disputed_at = now() where id = ${s.id}`;
    expect(await plan(u.id)).toBe('free');
    await sql`update subscriptions set disputed_at = null, current_period_end = now() - interval '3 days' where id = ${s.id}`;
    expect(await plan(u.id)).toBe('free'); // stale period: a missed webhook must not grant access forever
    await sql`update subscriptions set current_period_end = now() + interval '5 days', status = 'canceled' where id = ${s.id}`;
    expect(await plan(u.id)).toBe('free');
  });
});
