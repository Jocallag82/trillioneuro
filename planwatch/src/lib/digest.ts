// Builds and sends alert digests and tracked-application updates.
// Free plans get a weekly digest (Mondays, Irish time); paid plans can choose daily.
import 'server-only';
import { sql } from './db';
import { env } from './env';
import { sendEmail, signature } from './email';
import { EVENT_LABEL, shortTitle, submissionDeadline, type EventKind } from './planning';
import { fmtDate } from './util';
import { appPath } from './paths';
import { log } from './log';
import { recipientToken } from './unsubscribe';

type DigestItem = {
  alert_id: string; alert_name: string; application_id: string; reason: 'new' | 'decision';
  app_number: string; description: string; address: string; received_date: string | null; decision: string | null;
  council_slug: string; council_name: string;
};

const oneClick = (userId: string, token: string) => `${env.appUrl}/api/unsubscribe?u=${userId}&t=${token}`;

export function isWeeklyDay(now = new Date()): boolean {
  return new Intl.DateTimeFormat('en-IE', { timeZone: 'Europe/Dublin', weekday: 'short' }).format(now) === 'Mon';
}

export function renderDigest(user: { name: string; unsubUrl: string }, items: DigestItem[], maxItems: number, dashboardUrl: string, manageLine = `Manage your alerts: ${dashboardUrl}`) {
  const byAlert = new Map<string, DigestItem[]>();
  for (const it of items) byAlert.set(it.alert_name, [...(byAlert.get(it.alert_name) ?? []), it]);
  const lines: string[] = [`Hi ${user.name},`, '', `${items.length} planning ${items.length === 1 ? 'update matches' : 'updates match'} your alerts.`, ''];
  let shown = 0;
  for (const [name, list] of byAlert) {
    lines.push(`■ ${name} (${list.length})`, '');
    for (const it of list) {
      if (shown >= maxItems) break;
      shown++;
      const deadline = it.reason === 'new' ? submissionDeadline(it.received_date, it.description) : null;
      lines.push(
        `${it.reason === 'decision' ? `DECISION: ${it.decision ?? 'made'} — ` : ''}${shortTitle(it.description, 110)}`,
        `   ${it.address || 'Address not published'} · ${it.council_name} · Ref ${it.app_number}`,
        `   Received ${fmtDate(it.received_date)}${deadline ? ` · Observations by ~${fmtDate(deadline.date)} (estimate${deadline.weeks === 2 ? `: 2 weeks for small-scale solar or heat pumps, ~${fmtDate(deadline.fiveWeeks)} if other works are included` : ''})` : ''}`,
        `   ${env.appUrl}${appPath(it.council_slug, it.app_number)}?utm_source=digest&utm_medium=email`,
        '',
      );
    }
  }
  if (items.length > shown) lines.push(`…and ${items.length - shown} more. See them all: ${dashboardUrl}`, '');
  lines.push(manageLine, `Stop these emails: ${user.unsubUrl}`);
  const subject = `${items.length} new planning ${items.length === 1 ? 'match' : 'matches'}${byAlert.size === 1 ? ` · ${[...byAlert.keys()][0]}` : ''}`;
  return { subject: subject.slice(0, 140), text: lines.join('\n') + signature() };
}

export async function sendDigests(now = new Date()): Promise<{ users: number; emails: number; items: number }> {
  const weekly = isWeeklyDay(now);
  const [{ value: maxItemsRaw }] = await sql<{ value: unknown }[]>`select value from settings where key = 'digest_max_items'`;
  const maxItems = Math.max(5, Math.min(200, Number(maxItemsRaw) || 60));
  // Daily only for plans that include it and alerts set to daily; everything else waits for Monday.
  const due = await sql<(DigestItem & { user_id: string; email: string; display_name: string; unsub: string; recipients: string[] })[]>`
    select m.alert_id, al.name alert_name, m.application_id::text, m.reason, a.app_number, a.description, a.address,
           a.received_date::text, a.decision, c.slug council_slug, c.short_name council_name,
           u.id user_id, u.email, u.display_name, u.digest_unsub_token unsub, al.recipients[1:p.max_recipients] recipients
    from alert_matches m
    join alerts al on al.id = m.alert_id and al.active
    join users u on u.id = al.user_id and u.status = 'active' and u.email_verified_at is not null
    join plans p on p.code = effective_plan(u.id)
    join applications a on a.id = m.application_id and a.hidden_at is null
    join councils c on c.id = a.council_id
    where m.sent_at is null and (${weekly} or (al.frequency = 'daily' and p.daily_digest))
    order by u.id, al.created_at, a.received_date desc nulls last, a.id desc`;
  const byUser = new Map<string, (typeof due)[number][]>();
  for (const r of due) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
  let emails = 0;
  for (const [userId, rows] of byUser) {
    const first = rows[0];
    const items = rows;
    const unsubUrl = `${env.appUrl}/unsubscribe?u=${userId}&t=${first.unsub}`;
    const { subject, text } = renderDigest({ name: first.display_name, unsubUrl }, items, maxItems, `${env.appUrl}/dashboard`);
    const res = await sendEmail({ to: first.email, subject, text, template: 'digest', unsubscribeUrl: oneClick(userId, first.unsub) });
    emails++;
    // Extra recipients get the matches for the alerts that list them.
    const extra = new Map<string, typeof items>();
    for (const it of items) for (const r of it.recipients ?? []) extra.set(r, [...(extra.get(r) ?? []), it]);
    for (const [to, list] of extra) {
      // Each extra recipient gets their own signed opt-out (never the owner's link, which would pause the owner's alerts).
      const q = `u=${userId}&r=${encodeURIComponent(to)}&t=${recipientToken(userId, to)}`;
      const signup = `${env.appUrl}/register?utm_source=digest_cc&utm_medium=email`;
      const e = renderDigest({ name: 'there', unsubUrl: `${env.appUrl}/unsubscribe?${q}` }, list, maxItems, signup, `Get your own planning alerts (free): ${signup}`);
      await sendEmail({ to, subject: e.subject, text: e.text + `\n\nYou receive this because ${first.email} added you to a Planwatch alert.`, template: 'digest_cc',
        unsubscribeUrl: `${env.appUrl}/api/unsubscribe?${q}` });
      emails++;
    }
    // The digest is now in the outbox; delivery failures are retried from there (maintenance job), so the
    // matches are marked sent either way — otherwise tomorrow's digest would repeat them.
    if (!res.delivered) log('warn', 'digest.not_delivered', { user: userId, provider: !!env.resendApiKey });
    await sql`update alert_matches set sent_at = now()
              where sent_at is null and (alert_id, application_id, reason) in
                (select * from unnest(${sql.array(rows.map((r) => r.alert_id))}::uuid[], ${sql.array(rows.map((r) => r.application_id))}::bigint[], ${sql.array(rows.map((r) => r.reason))}::text[]))`;
  }
  return { users: byUser.size, emails, items: due.length };
}

export async function sendTrackingUpdates(): Promise<{ users: number; events: number }> {
  const rows = await sql<{ user_id: string; email: string; display_name: string; unsub: string; application_id: string; event_id: string;
    kind: EventKind; new_value: string | null; app_number: string; description: string; council_slug: string; council_name: string }[]>`
    select t.user_id, u.email, u.display_name, u.digest_unsub_token unsub, a.id::text application_id, e.id::text event_id, e.kind, e.new_value,
           a.app_number, a.description, c.slug council_slug, c.short_name council_name
    from tracked_applications t
    join users u on u.id = t.user_id and u.status = 'active' and u.email_verified_at is not null
    join application_events e on e.application_id = t.application_id and e.id > t.notified_through and e.kind <> 'new'
    join applications a on a.id = t.application_id and a.hidden_at is null
    join councils c on c.id = a.council_id
    order by t.user_id, e.id`;
  const byUser = new Map<string, (typeof rows)[number][]>();
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
  for (const [userId, list] of byUser) {
    const f = list[0];
    const unsubUrl = `${env.appUrl}/unsubscribe?u=${userId}&t=${f.unsub}`;
    const lines = [`Hi ${f.display_name},`, '', 'There are updates on planning applications you track:', ''];
    for (const r of list) {
      lines.push(`■ ${EVENT_LABEL[r.kind]}${r.new_value ? `: ${r.new_value}` : ''}`, `   ${shortTitle(r.description, 110)} — ${r.council_name}, ref ${r.app_number}`,
        `   ${env.appUrl}${appPath(r.council_slug, r.app_number)}`, '');
    }
    lines.push(`Tracked applications: ${env.appUrl}/dashboard/tracked`, `Stop these emails: ${unsubUrl}`);
    await sendEmail({ to: f.email, subject: `Update on ${list.length === 1 ? `planning application ${f.app_number}` : `${new Set(list.map((l) => l.application_id)).size} tracked applications`}`,
      text: lines.join('\n') + signature(), template: 'tracking', unsubscribeUrl: oneClick(userId, f.unsub) });
    // Advance each tracked row to its newest emailed event.
    const latest = new Map<string, string>();
    for (const r of list) latest.set(r.application_id, r.event_id);
    for (const [appId, evId] of latest) {
      await sql`update tracked_applications set notified_through = greatest(notified_through, ${evId}::bigint) where user_id = ${userId} and application_id = ${appId}`;
    }
  }
  return { users: byUser.size, events: rows.length };
}
