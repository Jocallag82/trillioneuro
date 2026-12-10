import 'server-only';
import { cache } from 'react';
import { sql } from './db';
import { log, errMsg } from './log';

export type Council = { id: number; name: string; slug: string; short_name: string; county: string; latest_received: string | null; app_count: number };
export type AppSummary = {
  id: string; app_number: string; description: string; address: string; status: string | null; app_type: string | null; decision: string | null;
  categories: string[]; received_date: string | null; decision_date: string | null; residential_units: number | null;
  council_slug: string; council_name: string;
};
export type AppDetail = AppSummary & {
  eircode: string | null; lat: number | null; lng: number | null; land_use: string | null; site_area: number | null; floor_area: number | null;
  one_off_house: boolean | null; decision_due_date: string | null; grant_date: string | null; expiry_date: string | null; withdrawn_date: string | null;
  fi_request_date: string | null; fi_received_date: string | null; appeal_ref: string | null; appeal_status: string | null; appeal_decision: string | null;
  appeal_decision_date: string | null; link: string | null; first_seen_at: Date; updated_at: Date; council_id: number; council_full_name: string;
};

/** During `next build` the database may be unreachable (CI); render empty rather than failing the build. */
async function safe<T>(label: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (process.env.NEXT_PHASE === 'phase-production-build') {
      log('warn', 'query.build_fallback', { label, error: errMsg(e) });
      return fallback;
    }
    throw e;
  }
}

const SUMMARY = sql`a.id::text, a.app_number, a.description, a.address, a.status, a.app_type, a.decision, a.categories,
  a.received_date::text, a.decision_date::text, a.residential_units, c.slug council_slug, c.short_name council_name`;

export const getCouncils = cache(() => safe('councils', [] as Council[], () =>
  sql<Council[]>`select id, name, slug, short_name, county, latest_received::text, app_count from councils order by short_name`));

export async function getCouncil(slug: string): Promise<Council | null> {
  return (await getCouncils()).find((c) => c.slug === slug) ?? null;
}

export async function latestApplications(opts: { councilId?: number; category?: string; limit?: number; days?: number } = {}): Promise<AppSummary[]> {
  return safe('latest', [] as AppSummary[], () => sql<AppSummary[]>`
    select ${SUMMARY} from applications a join councils c on c.id = a.council_id
    where a.hidden_at is null
      ${opts.councilId ? sql`and a.council_id = ${opts.councilId}` : sql``}
      ${opts.category ? sql`and a.categories @> array[${opts.category}]::text[]` : sql``}
      ${opts.days ? sql`and a.received_date >= current_date - ${opts.days}::int` : sql``}
    order by a.received_date desc nulls last, a.id desc
    limit ${Math.min(opts.limit ?? 30, 200)}`);
}

export type SearchParams = { q?: string; councilId?: number; category?: string; page?: number; pageSize?: number; decided?: 'granted' | 'refused' | 'pending' };
export async function searchApplications(p: SearchParams): Promise<{ rows: AppSummary[]; total: number }> {
  const pageSize = Math.min(p.pageSize ?? 25, 100);
  const page = Math.max(1, Math.min(p.page ?? 1, 200));
  const q = (p.q ?? '').trim().slice(0, 120);
  const where = sql`a.hidden_at is null
      ${q ? sql`and a.search @@ websearch_to_tsquery('english', ${q})` : sql``}
      ${p.councilId ? sql`and a.council_id = ${p.councilId}` : sql``}
      ${p.category ? sql`and a.categories @> array[${p.category}]::text[]` : sql``}
      ${p.decided === 'granted' ? sql`and a.decision ~* '(grant|conditional|approv)'` : p.decided === 'refused' ? sql`and a.decision ~* 'refus'` : p.decided === 'pending' ? sql`and a.decision is null and a.withdrawn_date is null` : sql``}`;
  const [rows, [{ total }]] = await Promise.all([
    sql<AppSummary[]>`select ${SUMMARY} from applications a join councils c on c.id = a.council_id where ${where}
                      order by a.received_date desc nulls last, a.id desc limit ${pageSize} offset ${(page - 1) * pageSize}`,
    sql<{ total: number }[]>`select count(*)::int total from (select 1 from applications a where ${where} limit 10000) x`,
  ]);
  return { rows, total };
}

export async function getApplication(councilSlug: string, appSlug: string): Promise<AppDetail | null> {
  const [row] = await sql<AppDetail[]>`
    select ${SUMMARY}, a.eircode, a.lat, a.lng, a.land_use, a.site_area::float8 site_area, a.floor_area::float8 floor_area, a.one_off_house,
           a.decision_due_date::text, a.grant_date::text, a.expiry_date::text, a.withdrawn_date::text, a.fi_request_date::text,
           a.fi_received_date::text, a.appeal_ref, a.appeal_status, a.appeal_decision, a.appeal_decision_date::text, a.link,
           a.first_seen_at, a.updated_at, a.council_id, c.name council_full_name
    from applications a join councils c on c.id = a.council_id
    where c.slug = ${councilSlug} and a.slug = ${appSlug} and a.hidden_at is null
    order by a.id limit 1`;
  return row ?? null;
}

export async function nearbyApplications(app: { id: string; lat: number | null; lng: number | null; council_id: number }, limit = 6): Promise<(AppSummary & { km: number })[]> {
  if (app.lat === null || app.lng === null) return [];
  // ~3 km bounding box, then exact distance ordering.
  return sql<(AppSummary & { km: number })[]>`
    select ${SUMMARY}, round((6371 * acos(least(1, cos(radians(${app.lat})) * cos(radians(a.lat)) * cos(radians(a.lng) - radians(${app.lng}))
             + sin(radians(${app.lat})) * sin(radians(a.lat)))))::numeric, 1)::float8 km
    from applications a join councils c on c.id = a.council_id
    where a.hidden_at is null and a.id <> ${app.id} and a.lat between ${app.lat - 0.027} and ${app.lat + 0.027}
      and a.lng between ${app.lng - 0.045} and ${app.lng + 0.045}
    order by km, a.received_date desc nulls last limit ${limit}`;
}

export async function applicationEvents(appId: string) {
  return sql<{ kind: string; old_value: string | null; new_value: string | null; created_at: Date }[]>`
    select kind, old_value, new_value, created_at from application_events where application_id = ${appId} order by id desc limit 20`;
}

export type CategoryCount = { category: string; n: number };
export async function categoryCounts(councilId?: number, days = 90): Promise<CategoryCount[]> {
  return safe('catcounts', [] as CategoryCount[], () => sql<CategoryCount[]>`
    select unnest(categories) category, count(*)::int n from applications
    where hidden_at is null and received_date >= current_date - ${days}::int ${councilId ? sql`and council_id = ${councilId}` : sql``}
    group by 1 order by 2 desc`);
}

/** Council×category pages are indexed only with enough real content (≥10 applications in 12 months). */
export const MIN_INDEXABLE = 10;
export const indexableCouncilCategories = cache(() => safe('cc-matrix', new Set<string>(), async () => {
  const rows = await sql<{ slug: string; category: string }[]>`
    select c.slug, x.category from (
      select council_id, unnest(categories) category from applications where hidden_at is null and received_date >= current_date - 365
    ) x join councils c on c.id = x.council_id group by 1, 2 having count(*) >= ${MIN_INDEXABLE}`;
  return new Set(rows.map((r) => `${r.slug}/${r.category}`));
}));

export type Stats = { week: number; month: number; total: number; councils: number; newest: string | null };
export const nationalStats = cache(() => safe('stats', { week: 0, month: 0, total: 0, councils: 0, newest: null } as Stats, async () => {
  const [r] = await sql<Stats[]>`
    select count(*) filter (where received_date >= current_date - 7)::int as week,
           count(*) filter (where received_date >= current_date - 30)::int as month,
           count(*)::int as total, count(distinct council_id)::int as councils, max(received_date)::text as newest
    from applications where hidden_at is null`;
  return r;
}));

export async function councilStats(councilId: number) {
  const [r] = await sql<{ week: number; month: number; quarter: number; granted: number; refused: number; decided: number; median_days: number | null }[]>`
    select count(*) filter (where received_date >= current_date - 7)::int as week,
           count(*) filter (where received_date >= current_date - 30)::int as month,
           count(*) filter (where received_date >= current_date - 90)::int as quarter,
           count(*) filter (where decision_date >= current_date - 365 and decision ~* '(grant|conditional|approv)')::int as granted,
           count(*) filter (where decision_date >= current_date - 365 and decision ~* 'refus')::int as refused,
           count(*) filter (where decision_date >= current_date - 365)::int as decided,
           percentile_cont(0.5) within group (order by (decision_date - received_date)) filter (where decision_date >= current_date - 365 and decision_date >= received_date)::float8 as median_days
    from applications where council_id = ${councilId} and hidden_at is null`;
  return r;
}
