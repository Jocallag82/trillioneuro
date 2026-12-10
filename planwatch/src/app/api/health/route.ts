import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { emailConfigured } from '@/lib/email';
import { paymentsStatus } from '@/lib/env';
import { log, errMsg } from '@/lib/log';

export const dynamic = 'force-dynamic';

// Liveness/readiness for uptime monitoring. Reports state only — never configuration values.
export async function GET() {
  let database = 'ok';
  let lastSync: string | null = null;
  let syncAgeHours: number | null = null;
  try {
    const [r] = await sql<{ finished_at: Date | null }[]>`select max(finished_at) finished_at from job_runs where job = 'ingest' and status in ('ok', 'partial')`;
    lastSync = r?.finished_at ? new Date(r.finished_at).toISOString() : null;
    syncAgeHours = r?.finished_at ? Math.round((Date.now() - new Date(r.finished_at).getTime()) / 36e5) : null;
  } catch (e) {
    database = 'error';
    log('error', 'health.db_failed', { error: errMsg(e) });
  }
  const syncOk = syncAgeHours !== null && syncAgeHours <= 50;
  const body = { ok: database === 'ok', database, sync: syncOk ? 'ok' : 'stale', lastSync, payments: paymentsStatus().mode, email: emailConfigured() ? 'configured' : 'not_configured' };
  return NextResponse.json(body, { status: body.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
