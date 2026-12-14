// Daily sync from the national planning applications dataset (ArcGIS FeatureServer, CC BY 4.0).
// Idempotent and resumable: rows are keyed by (council, application number) and only written
// when their content hash changes; every real change is recorded as an application_event.
import type postgres from 'postgres';
import { COUNCILS, SOURCE_FIELDS, diffEvents, normaliseFeature, type CouncilDef, type NormalisedApp, type SourceFeature } from './planning';

type Sql = postgres.Sql<Record<string, never>>;
export type FetchPage = (where: string, offset: number, pageSize: number) => Promise<{ features: SourceFeature[]; exceeded: boolean }>;

export type IngestOptions = {
  sql: Sql;
  fetchPage: FetchPage;
  /** Applications received in the last N days are re-read every run. */
  windowDays: number;
  /** …plus anything decided in the last N days (late decisions on older applications). */
  decisionWindowDays: number;
  startOffset?: number;
  pageSize?: number;
  /** Stop starting new pages after this many ms (serverless time budget). */
  timeBudgetMs?: number;
  now?: Date;
  /** Councils kept current by their own feed: national rows for them are inserted if missing, never updated. */
  insertOnlyCouncils?: Set<string>;
};

export type IngestResult = {
  fetched: number; inserted: number; updated: number; unchanged: number; skipped: number; events: number;
  pages: number; done: boolean; nextOffset: number; where: string;
};

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function buildWhere(windowDays: number, decisionWindowDays: number, now = new Date()): string {
  const from = isoDay(new Date(now.getTime() - windowDays * 86400000));
  const dec = isoDay(new Date(now.getTime() - decisionWindowDays * 86400000));
  return `ReceivedDate >= DATE '${from}' OR DecisionDate >= DATE '${dec}'`;
}

/** Live fetcher for the ArcGIS REST endpoint, with retries and a hard timeout. */
export function arcgisFetcher(baseUrl: string, fetchImpl: typeof fetch = fetch): FetchPage {
  return async (where, offset, pageSize) => {
    const params = new URLSearchParams({
      where,
      outFields: SOURCE_FIELDS.join(','),
      orderByFields: 'OBJECTID ASC',
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
      outSR: '4326',
      returnGeometry: 'true',
      f: 'json',
    });
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const r = await fetchImpl(`${baseUrl}/query?${params}`, {
          headers: { 'User-Agent': 'Planwatch.ie data sync (+https://planwatch.ie/data-sources)' },
          signal: AbortSignal.timeout(45_000),
        });
        if (!r.ok) throw new Error(`source HTTP ${r.status}`);
        const body = (await r.json()) as { features?: SourceFeature[]; exceededTransferLimit?: boolean; error?: { message?: string } };
        if (body.error) throw new Error(`source error: ${body.error.message ?? 'unknown'}`);
        if (!Array.isArray(body.features)) throw new Error('source returned no features array');
        return { features: body.features, exceeded: !!body.exceededTransferLimit };
      } catch (e) {
        lastErr = e;
        if (attempt < 3) await new Promise((res) => setTimeout(res, attempt * 1500));
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  };
}

export async function councilIds(sql: Sql, defs: CouncilDef[]): Promise<Map<string, number>> {
  if (!defs.length) return new Map();
  const uniq = Array.from(new Map(defs.map((d) => [d.name, d])).values());
  const rows = await sql<{ id: number; name: string }[]>`
    insert into councils ${sql(uniq.map((d) => ({ name: d.name, slug: d.slug, short_name: d.short, county: d.county })))}
    on conflict (name) do update set short_name = excluded.short_name
    returning id, name`;
  return new Map(rows.map((r) => [r.name, Number(r.id)]));
}

export async function ensureCouncils(sql: Sql) {
  await councilIds(sql, COUNCILS);
}

type Existing = {
  id: string; council_id: number; app_number: string; content_hash: string; status: string | null; decision: string | null;
  fi_request_date: string | null; appeal_ref: string | null; appeal_status: string | null; appeal_decision: string | null; withdrawn_date: string | null;
};

export const COLS = ['council_id', 'app_number', 'description', 'address', 'eircode', 'lat', 'lng', 'status', 'app_type', 'decision', 'land_use',
  'categories', 'site_area', 'floor_area', 'residential_units', 'one_off_house', 'received_date', 'decision_due_date', 'decision_date',
  'grant_date', 'expiry_date', 'withdrawn_date', 'fi_request_date', 'fi_received_date', 'appeal_ref', 'appeal_status', 'appeal_decision',
  'appeal_decision_date', 'link', 'content_hash'] as const;

// Static column list only — no user input reaches this fragment.
const UPDATE_SET = COLS.filter((c) => c !== 'council_id' && c !== 'app_number').map((c) => `${c} = excluded.${c}`).join(', ');

export type Comparable = Parameters<typeof diffEvents>[0] & object;

/** Nothing known yet: used as the "before" of a row first seen through a decision or appeal, so it raises
 *  decision/appeal events rather than a "new application" one. */
export const NOTHING_KNOWN: Comparable = {
  status: null, decision: null, fi_request_date: null, appeal_ref: null, appeal_status: null, appeal_decision: null, withdrawn_date: null,
};

export type UpsertOptions = {
  /** Existing rows for which this returns true are left untouched. */
  insertOnly?: (a: NormalisedApp) => boolean;
  /** The "before" state used for event detection when a row is new (default: null, i.e. a "new" event). */
  prevForNew?: (a: NormalisedApp) => Comparable | null;
};

/** Writes rows whose content changed and records an application_event for every real change. */
export async function upsertApps(sql: Sql, apps: NormalisedApp[], opts: UpsertOptions = {}) {
  if (!apps.length) return { inserted: 0, updated: 0, unchanged: 0, events: 0 };
  const ids = await councilIds(sql, apps.map((a) => a.council));
  // Last one wins if the source repeats a key within a page.
  const byKey = new Map<string, NormalisedApp & { council_id: number }>();
  for (const a of apps) byKey.set(`${ids.get(a.council.name)}|${a.app_number}`, { ...a, council_id: ids.get(a.council.name)! });
  const rows = Array.from(byKey.values());
  if (!rows.length) return { inserted: 0, updated: 0, unchanged: 0, events: 0 };

  return sql.begin(async (tx) => {
    const existing = await tx<Existing[]>`
      select a.id::text, a.council_id, a.app_number, a.content_hash, a.status, a.decision, a.fi_request_date::text, a.appeal_ref,
             a.appeal_status, a.appeal_decision, a.withdrawn_date::text
      from applications a
      join unnest(${tx.array(rows.map((r) => r.council_id))}::smallint[], ${tx.array(rows.map((r) => r.app_number))}::text[]) k(cid, num)
        on a.council_id = k.cid and a.app_number = k.num
      for update of a`;
    const prev = new Map(existing.map((e) => [`${e.council_id}|${e.app_number}`, e]));
    const changed = rows.filter((r) => {
      const before = prev.get(`${r.council_id}|${r.app_number}`);
      if (before && opts.insertOnly?.(r)) return false;
      return before?.content_hash !== r.content_hash;
    });
    if (!changed.length) return { inserted: 0, updated: 0, unchanged: rows.length, events: 0 };

    const values = changed.map((r) => Object.fromEntries(COLS.map((c) => [c, (r as unknown as Record<string, unknown>)[c]])));
    const written = await tx<{ id: string; council_id: number; app_number: string }[]>`
      insert into applications ${tx(values as never, COLS as unknown as string[])}
      on conflict (council_id, app_number) do update set
        ${tx.unsafe(UPDATE_SET)}, updated_at = now()
      returning id::text, council_id, app_number`;
    const idByKey = new Map(written.map((w) => [`${w.council_id}|${w.app_number}`, w.id]));

    const events: { application_id: string; kind: string; old_value: string | null; new_value: string | null }[] = [];
    let inserted = 0;
    for (const r of changed) {
      const key = `${r.council_id}|${r.app_number}`;
      const known = prev.get(key) ?? null;
      if (!known) inserted++;
      const before = known ?? (opts.prevForNew ? opts.prevForNew(r) : null);
      for (const ev of diffEvents(before, r)) events.push({ application_id: idByKey.get(key)!, ...ev });
    }
    if (events.length) await tx`insert into application_events ${tx(events as never, ['application_id', 'kind', 'old_value', 'new_value'])}`;
    return { inserted, updated: changed.length - inserted, unchanged: rows.length - changed.length, events: events.length };
  });
}

export async function runIngest(o: IngestOptions): Promise<IngestResult> {
  const pageSize = o.pageSize ?? 2000;
  const started = Date.now();
  const where = buildWhere(o.windowDays, o.decisionWindowDays, o.now);
  const res: IngestResult = { fetched: 0, inserted: 0, updated: 0, unchanged: 0, skipped: 0, events: 0, pages: 0, done: false, nextOffset: o.startOffset ?? 0, where };
  for (;;) {
    if (o.timeBudgetMs && res.pages > 0 && Date.now() - started > o.timeBudgetMs) break;
    const { features, exceeded } = await o.fetchPage(where, res.nextOffset, pageSize);
    res.pages++;
    res.fetched += features.length;
    const apps: NormalisedApp[] = [];
    for (const f of features) {
      const n = normaliseFeature(f);
      if (n) apps.push(n);
      else res.skipped++;
    }
    const only = o.insertOnlyCouncils;
    const w = await upsertApps(o.sql, apps, only?.size ? { insertOnly: (a) => only.has(a.council.name) } : {});
    res.inserted += w.inserted; res.updated += w.updated; res.unchanged += w.unchanged; res.events += w.events;
    res.nextOffset += features.length;
    if (!features.length || (!exceeded && features.length < pageSize)) { res.done = true; break; }
  }
  if (res.done) await refreshCouncilStats(o.sql);
  return res;
}

export async function refreshCouncilStats(sql: Sql) {
  await sql`
    update councils c set app_count = s.n, latest_received = s.latest, updated_at = now()
    from (select council_id, count(*)::int n, max(received_date) latest from applications where hidden_at is null group by council_id) s
    where s.council_id = c.id`;
}
