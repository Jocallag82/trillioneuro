import crypto from 'node:crypto';

export function sha256(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function fmtDate(iso: string | Date | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IE', { ...opts, timeZone: 'Europe/Dublin' }).format(d);
}

export function fmtEuro(cents: number): string {
  return new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
}

export function fmtNum(n: number | bigint | null | undefined): string {
  return new Intl.NumberFormat('en-IE').format(Number(n ?? 0));
}

/** Today's date in Ireland as YYYY-MM-DD. */
export function todayIE(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** CSV cell: quoted, with formula-injection protection for spreadsheet apps. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** True when a YYYY-MM-DD date is missing or more than `days` days before today (Irish time). */
export function staleSince(date: string | null | undefined, days: number, now = new Date()): boolean {
  if (!date) return true;
  return (Date.parse(`${todayIE(now)}T00:00:00Z`) - Date.parse(`${date.slice(0, 10)}T00:00:00Z`)) / 86400_000 > days;
}
