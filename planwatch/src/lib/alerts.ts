// Alert matching: after each sync, new applications (and, optionally, decisions) are matched
// against every active alert and queued in alert_matches. Matching is the same pure function
// the alert editor uses for its live preview, so what users see is what they get.
import type postgres from 'postgres';
import { compileAlert, type AlertCriteria, type MatchableApp } from './planning';

type Sql = postgres.Sql<Record<string, never>>;

export type AlertRow = AlertCriteria & {
  id: string; user_id: string; name: string; include_decisions: boolean; frequency: 'daily' | 'weekly';
  recipients: string[]; active: boolean; matched_through: Date; created_at: Date;
};

type CandidateApp = MatchableApp & { id: string; first_seen_at: Date };

/** Only fresh applications trigger "new" alerts: a backfill of old records must not flood inboxes. */
export const FRESH_DAYS = 60;

export async function runMatching(sql: Sql, now = new Date()): Promise<{ alerts: number; matched: number; decisions: number }> {
  // Alerts beyond a user's plan allowance (e.g. after a downgrade) are paused, oldest kept.
  const alerts = await sql<AlertRow[]>`
    select a.* from (
      select a.*, row_number() over (partition by a.user_id order by a.created_at) rn, p.max_alerts
      from alerts a join users u on u.id = a.user_id and u.status = 'active' and u.email_verified_at is not null
      join plans p on p.code = effective_plan(a.user_id)
      where a.active
    ) a where a.rn <= a.max_alerts`;
  if (!alerts.length) return { alerts: 0, matched: 0, decisions: 0 };

  const since = new Date(Math.min(...alerts.map((a) => new Date(a.matched_through).getTime())));
  const apps = await sql<CandidateApp[]>`
    select id::text, council_id, categories, description, address, residential_units, floor_area::float8 floor_area, lat, lng, first_seen_at
    from applications
    where first_seen_at > ${since} and first_seen_at <= ${now} and hidden_at is null
      -- Only genuinely new applications: a row first seen through a decision or appeal list has no received date.
      and received_date >= (${now}::timestamptz - make_interval(days => ${FRESH_DAYS}))::date`;
  const decisions = await sql<(CandidateApp & { event_at: Date })[]>`
    select a.id::text, a.council_id, a.categories, a.description, a.address, a.residential_units, a.floor_area::float8 floor_area, a.lat, a.lng,
           a.first_seen_at, max(e.created_at) event_at
    from application_events e join applications a on a.id = e.application_id
    where e.kind = 'decision' and e.created_at > ${since} and e.created_at <= ${now} and a.hidden_at is null
    group by a.id`;

  const rows: { alert_id: string; application_id: string; reason: string }[] = [];
  let decisionCount = 0;
  for (const alert of alerts) {
    const test = compileAlert(alert);
    const from = new Date(alert.matched_through).getTime();
    for (const app of apps) if (new Date(app.first_seen_at).getTime() > from && test(app)) rows.push({ alert_id: alert.id, application_id: app.id, reason: 'new' });
    if (alert.include_decisions) {
      for (const app of decisions) {
        if (new Date(app.event_at).getTime() > from && test(app)) { rows.push({ alert_id: alert.id, application_id: app.id, reason: 'decision' }); decisionCount++; }
      }
    }
  }
  await sql.begin(async (tx) => {
    for (let i = 0; i < rows.length; i += 1000) {
      await tx`insert into alert_matches ${tx(rows.slice(i, i + 1000) as never, ['alert_id', 'application_id', 'reason'])} on conflict do nothing`;
    }
    await tx`update alerts set matched_through = ${now} where id = any(${tx.array(alerts.map((a) => a.id))}::uuid[]) and matched_through < ${now}`;
  });
  return { alerts: alerts.length, matched: rows.length, decisions: decisionCount };
}

/** Preview: how many applications received in the last `days` days this alert would have matched. */
export async function previewAlert(sql: Sql, criteria: AlertCriteria, days = 30) {
  const apps = await sql<(MatchableApp & { id: string; app_number: string; received_date: string; slug: string; council_slug: string; council_name: string })[]>`
    select a.id::text, a.app_number, a.received_date::text, a.council_id, a.categories, a.description, a.address, a.residential_units,
           a.floor_area::float8 floor_area, a.lat, a.lng, c.slug council_slug, c.short_name council_name
    from applications a join councils c on c.id = a.council_id
    where a.hidden_at is null and a.received_date >= current_date - ${days}::int
      ${criteria.council_ids.length ? sql`and a.council_id = any(string_to_array(${criteria.council_ids.map(Number).join(',')}, ',')::smallint[])` : sql``}
    order by a.received_date desc, a.id desc`;
  const test = compileAlert(criteria);
  const hits = apps.filter(test);
  return { total: hits.length, sample: hits.slice(0, 8) };
}
