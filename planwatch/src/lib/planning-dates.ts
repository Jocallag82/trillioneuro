// Client-safe date rules (used by the deadline calculator in the browser).
// ───────────────────────── Observation deadline ─────────────────────────
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Is this calendar day inside the 24 Dec – 1 Jan period that the Planning Acts disregard?
 *  (s.251 of the 2000 Act; s.402 of the 2024 Act, for any period of a year or less.) */
export function isChristmasPeriod(iso: string): boolean {
  const md = iso.slice(5);
  return md >= '12-24' || md <= '01-01';
}

/**
 * Last day for a third-party submission/observation: the period of five weeks (two for small-scale
 * solar and heat pump applications) beginning on the date the council received the application,
 * ignoring 24 December – 1 January inclusive. The same under the 2000 Act (2001 Regulations art. 29)
 * and the 2024 Act (2026 Control of Development Regulations, reg. 17). An estimate for planning ahead:
 * the council's own file and the site notice are authoritative.
 */
export function observationDeadline(received: string | null, weeks: 2 | 5 = 5): string | null {
  if (!received || !/^\d{4}-\d{2}-\d{2}$/.test(received)) return null;
  let counted = 0;
  let day = received;
  for (;;) {
    if (!isChristmasPeriod(day)) counted++;
    if (counted === weeks * 7) return day;
    day = addDays(day, 1);
  }
}

/**
 * Applications for small-scale solar energy equipment (11 kW or less) or a heat pump that is not ground
 * source have a two-week submission period (S.I. 274/2025). The capacity is rarely in the description,
 * so this flags descriptions that may qualify; callers show the five-week date as well.
 */
export function maybeTwoWeekPeriod(description: string | null | undefined): boolean {
  const d = (description ?? '').toLowerCase();
  const solar = /\bsolar\b|photovoltaic|\bp\.?v\.? ?(panel|array|module|system)/.test(d) && !/solar (farm|park)|\d\s*mw\b|megawatt/.test(d);
  const heatPump = /heat[- ]?pump/.test(d) && !/ground[- ]?source/.test(d);
  return solar || heatPump;
}

/** The submission deadline to show: the earlier, two-week date when the application may qualify for it. */
export function submissionDeadline(received: string | null, description: string | null | undefined) {
  const fiveWeeks = observationDeadline(received, 5);
  if (!fiveWeeks) return null;
  return maybeTwoWeekPeriod(description)
    ? { date: observationDeadline(received, 2)!, weeks: 2 as const, fiveWeeks }
    : { date: fiveWeeks, weeks: 5 as const, fiveWeeks };
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400000);
}

