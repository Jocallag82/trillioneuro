import { NextResponse } from 'next/server';
import { cronAuthorised, ingestJob } from '@/lib/jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Manual/backfill sync. Resumable: call again with ?offset=<nextOffset> until done=true.
//   curl -H "Authorization: Bearer $CRON_SECRET" "https://planwatch.ie/api/cron/ingest?days=730&offset=0"
export async function GET(req: Request) {
  if (!cronAuthorised(req)) return new NextResponse('Unauthorized', { status: 401 });
  const u = new URL(req.url);
  const days = Math.min(3650, Math.max(1, Number(u.searchParams.get('days')) || 180));
  const offset = Math.max(0, Number(u.searchParams.get('offset')) || 0);
  const r = await ingestJob({ windowDays: days, startOffset: offset, timeBudgetMs: 240_000 });
  return NextResponse.json(r, { status: r.ok ? 200 : 500 });
}
