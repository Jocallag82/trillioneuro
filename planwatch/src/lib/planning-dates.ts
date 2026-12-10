// Client-safe date rules (used by the deadline calculator in the browser).
// ───────────────────────── Observation deadline ─────────────────────────
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Is this calendar day inside the 24 Dec – 1 Jan period that the Planning Acts disregard? */
export function isChristmasPeriod(iso: string): boolean {
  const md = iso.slice(5);
  return md >= '12-24' || md <= '01-01';
}

/**
 * Last day for a third-party submission/observation: the period of five weeks beginning on the
 * date the council received the application, ignoring 24 December – 1 January inclusive.
 * An estimate for planning ahead: the council's own file is authoritative.
 */
export function observationDeadline(received: string | null): string | null {
  if (!received || !/^\d{4}-\d{2}-\d{2}$/.test(received)) return null;
  let counted = 0;
  let day = received;
  for (;;) {
    if (!isChristmasPeriod(day)) counted++;
    if (counted === 35) return day;
    day = addDays(day, 1);
  }
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400000);
}

