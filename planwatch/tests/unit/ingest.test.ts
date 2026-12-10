import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb, testSql } from './db';
import { buildWhere, runIngest, type FetchPage } from '@/lib/ingest';
import fixture from '../fixtures/source-page.json';
import type { SourceFeature } from '@/lib/planning';

const features = (fixture as { features: SourceFeature[] }).features;
const sql = testSql();

function pager(all: SourceFeature[]): FetchPage & { calls: number } {
  const f = (async (_where: string, offset: number, size: number) => {
    f.calls++;
    const page = all.slice(offset, offset + size);
    return { features: page, exceeded: offset + size < all.length };
  }) as FetchPage & { calls: number };
  f.calls = 0;
  return f;
}

beforeAll(resetDb);
afterAll(() => sql.end());

describe('ingest', () => {
  it('builds a date window query', () => {
    expect(buildWhere(180, 45, new Date('2026-12-10T06:00:00Z'))).toBe("ReceivedDate >= DATE '2026-06-13' OR DecisionDate >= DATE '2026-10-26'");
  });

  it('loads a source page in several requests, records "new" events and council stats', async () => {
    const fetchPage = pager(features);
    const r = await runIngest({ sql: sql as never, fetchPage, windowDays: 180, decisionWindowDays: 45, pageSize: 25 });
    expect(r.done).toBe(true);
    expect(fetchPage.calls).toBe(4);
    expect(r.fetched).toBe(features.length);
    expect(r.inserted).toBe(features.length);
    const [{ n }] = await sql`select count(*)::int n from applications`;
    expect(n).toBe(features.length);
    const [{ e }] = await sql`select count(*)::int e from application_events where kind = 'new'`;
    expect(e).toBe(features.length);
    const councils = await sql`select name, app_count, latest_received from councils where app_count > 0`;
    expect(councils.length).toBeGreaterThan(3);
  });

  it('is idempotent: a second run writes nothing', async () => {
    const r = await runIngest({ sql: sql as never, fetchPage: pager(features), windowDays: 180, decisionWindowDays: 45 });
    expect(r.inserted + r.updated + r.events).toBe(0);
    expect(r.unchanged).toBe(features.length);
  });

  it('detects a decision and records exactly one event', async () => {
    const changed = features.map((f, i) => (i === 0 ? { ...f, attributes: { ...f.attributes, Decision: 'GRANT PERMISSION', DecisionDate: Date.parse('2026-12-09') } } : f));
    const r = await runIngest({ sql: sql as never, fetchPage: pager(changed), windowDays: 180, decisionWindowDays: 45 });
    expect(r.updated).toBe(1);
    expect(r.events).toBe(1);
    const [ev] = await sql`select kind, new_value from application_events where kind = 'decision'`;
    expect(ev).toMatchObject({ kind: 'decision', new_value: 'Grant permission' });
    const [app] = await sql`select decision, decision_date::text from applications a join application_events e on e.application_id = a.id where e.kind = 'decision'`;
    expect(app).toMatchObject({ decision: 'Grant permission', decision_date: '2026-12-09' });
  });

  it('stops at the time budget and can resume from nextOffset', async () => {
    const slow: FetchPage = async (w, offset, size) => { await new Promise((r) => setTimeout(r, 30)); return pager(features)(w, offset, size); };
    const first = await runIngest({ sql: sql as never, fetchPage: slow, windowDays: 180, decisionWindowDays: 45, pageSize: 10, timeBudgetMs: 1 });
    expect(first.done).toBe(false);
    expect(first.nextOffset).toBe(10);
    const rest = await runIngest({ sql: sql as never, fetchPage: slow, windowDays: 180, decisionWindowDays: 45, pageSize: 10, startOffset: first.nextOffset });
    expect(rest.done).toBe(true);
  });

  it('surfaces source errors instead of silently succeeding', async () => {
    const broken: FetchPage = async () => { throw new Error('source HTTP 503'); };
    await expect(runIngest({ sql: sql as never, fetchPage: broken, windowDays: 1, decisionWindowDays: 1 })).rejects.toThrow('503');
  });
});
