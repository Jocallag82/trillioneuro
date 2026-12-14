import 'server-only';
import { sql } from './db';
import { env } from './env';
import { log, errMsg } from './log';
import { sendEmail, templates, retryOutbox } from './email';
import { rateLimit } from './security';
import { runIngest, arcgisFetcher, ensureCouncils, type IngestResult } from './ingest';
import { runDccWeekly, DCC_COUNCIL, DCC_LISTS_URL, type DccRunResult } from './dcc-weekly';
import { runMatching } from './alerts';
import { sendDigests, sendTrackingUpdates } from './digest';

/** Runs a named job, recording it in job_runs; failures are logged and emailed to the operator (max every 12h per job). */
export async function withJob<T extends Record<string, unknown>>(job: string, fn: () => Promise<T>, partial?: (r: T) => boolean) {
  const [run] = await sql<{ id: string }[]>`insert into job_runs (job) values (${job}) returning id::text`;
  const t0 = Date.now();
  try {
    const result = await fn();
    const status = partial?.(result) ? 'partial' : 'ok';
    await sql`update job_runs set finished_at = now(), status = ${status}, detail = ${sql.json({ ...result, ms: Date.now() - t0 } as never)} where id = ${run.id}`;
    log('info', `job.${job}`, { status, ms: Date.now() - t0, ...result });
    return { ok: true as const, status, result };
  } catch (e) {
    const error = errMsg(e);
    await sql`update job_runs set finished_at = now(), status = 'error', error = ${error} where id = ${run.id}`;
    log('error', `job.${job}.failed`, { error, ms: Date.now() - t0 });
    await notifyOperator(`job ${job} failed`, `The ${job} job failed at ${new Date().toISOString()}.\n\nError: ${error}`, `job-fail:${job}`);
    return { ok: false as const, status: 'error', error };
  }
}

export async function notifyOperator(subject: string, details: string, dedupeKey: string) {
  try {
    if (await rateLimit(`ops:${dedupeKey}`, 1, 12 * 3600)) await sendEmail({ to: env.alertEmail, template: 'ops_alert', ...templates.adminAlert(subject, details) });
  } catch (e) {
    log('error', 'ops.notify_failed', { error: errMsg(e) });
  }
}

async function setting(key: string, fallback: number): Promise<number> {
  const [r] = await sql<{ value: unknown }[]>`select value from settings where key = ${key}`;
  const n = Number(r?.value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export async function ingestJob(opts: { windowDays?: number; startOffset?: number; timeBudgetMs?: number } = {}) {
  return withJob<IngestResult>('ingest', async () => {
    await ensureCouncils(sql as never);
    return runIngest({
      sql: sql as never,
      fetchPage: arcgisFetcher(env.sourceUrl),
      windowDays: opts.windowDays ?? (await setting('sync_window_days', 180)),
      decisionWindowDays: await setting('decision_window_days', 45),
      startOffset: opts.startOffset ?? 0,
      timeBudgetMs: opts.timeBudgetMs ?? 200_000,
      insertOnlyCouncils: ownFeedCouncils(),
    });
  }, (r) => !r.done);
}

/** Councils kept current by their own feed rather than the national dataset. */
export function ownFeedCouncils(): Set<string> {
  return new Set(env.councilFeeds.has('dublin-city') ? [DCC_COUNCIL] : []);
}

/** Weekly lists: allow for a late upload over a bank holiday before raising the alarm. */
const DCC_STALE_DAYS = 16;

/** Council feeds that fill gaps in the national dataset (Dublin City's weekly lists). */
export async function councilFeedsJob() {
  type Dcc = DccRunResult & { newestStoredWeek: string | null; stale: boolean };
  return withJob<{ dublinCity: Dcc | 'off' }>('council-feeds', async () => {
    if (!env.councilFeeds.has('dublin-city')) return { dublinCity: 'off' };
    const pageUrl = env.dccListsUrl ?? DCC_LISTS_URL;
    const run = await runDccWeekly({ sql: sql as never, pageUrl });
    const [{ newest }] = await sql<{ newest: string | null }[]>`select max(week_end)::text newest from source_documents where source = 'dcc-weekly'`;
    const stale = !newest || Date.now() - Date.parse(newest) > DCC_STALE_DAYS * 86_400_000;
    if (stale) {
      await notifyOperator('Dublin City weekly lists look stale', `The newest Dublin City weekly list processed covers the week ending ${newest ?? '(none yet)'}. Check ${pageUrl} and /admin.`, 'stale-dcc');
    }
    return { dublinCity: { ...run, newestStoredWeek: newest, stale } };
  }, (r) => r.dublinCity !== 'off' && (r.dublinCity.unreadable > 0 || r.dublinCity.stale));
}

/** Housekeeping: retention policy and mail retries. */
export async function maintenance() {
  const r = await sql.begin(async (tx) => {
    const sessions = await tx`delete from sessions where expires_at < now() returning id`;
    const tokens = await tx`delete from email_tokens where expires_at < now() - interval '7 days' returning token_hash`;
    const limits = await tx`delete from rate_limits where window_start < now() - interval '2 days' returning key`;
    const outbox = await tx`delete from email_outbox where created_at < now() - interval '90 days' returning id`;
    const matches = await tx`delete from alert_matches where sent_at < now() - interval '180 days' returning alert_id`;
    const jobs = await tx`delete from job_runs where started_at < now() - interval '90 days' returning id`;
    const stripeEvents = await tx`delete from stripe_events where processed_at < now() - interval '180 days' returning id`;
    return { sessions: sessions.length, tokens: tokens.length, limits: limits.length, outbox: outbox.length, matches: matches.length, jobs: jobs.length, stripeEvents: stripeEvents.length };
  });
  const mail = await retryOutbox();
  return { ...r, mailRetried: mail.retried, mailDelivered: mail.delivered };
}

/** Warn the operator when the national dataset looks stale (no new applications for 4+ days). */
export async function freshnessCheck() {
  const [r] = await sql<{ newest: Date | null; added: number }[]>`
    select max(first_seen_at) newest, count(*) filter (where first_seen_at > now() - interval '4 days')::int added from applications`;
  const stale = !r.newest || r.added === 0;
  if (stale) await notifyOperator('source data looks stale', `No new planning applications were added in the last 4 days (newest: ${r.newest?.toISOString() ?? 'never'}). Check ${env.sourceUrl} and /admin.`, 'stale-source');
  return { stale, addedLast4Days: r.added };
}

/** The whole daily pipeline. Each stage is recorded separately so one failure doesn't hide the others. */
export async function dailyPipeline() {
  const ingest = await ingestJob();
  const councilFeeds = await councilFeedsJob();
  const matching = await withJob('match', async () => runMatching(sql as never));
  const digests = await withJob('digest', async () => sendDigests());
  const tracking = await withJob('tracking', async () => sendTrackingUpdates());
  const housekeeping = await withJob('maintenance', maintenance);
  const freshness = await withJob('freshness', freshnessCheck);
  return { ingest, councilFeeds, matching, digests, tracking, housekeeping, freshness };
}

export function cronAuthorised(req: Request): boolean {
  const h = req.headers.get('authorization') || '';
  return !!env.cronSecret && h.length === env.cronSecret.length + 7 && timingSafe(h, `Bearer ${env.cronSecret}`);
}

import crypto from 'node:crypto';
function timingSafe(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
