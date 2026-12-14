import { describe, expect, it } from 'vitest';
import {
  categorise, compileAlert, councilFor, decisionOutcome, diffEvents, distanceKm, findEircode, isChristmasPeriod, keywordRegex,
  maybeTwoWeekPeriod, normaliseEircode, normaliseFeature, normaliseStatus, normaliseType, observationDeadline, parseKeywords, shortTitle, slugify, submissionDeadline, COUNCILS,
  type AlertCriteria, type MatchableApp,
} from '@/lib/planning';
import fixture from '../fixtures/source-page.json';

describe('councils', () => {
  it('lists all 31 Irish planning authorities with unique slugs', () => {
    expect(COUNCILS).toHaveLength(31);
    expect(new Set(COUNCILS.map((c) => c.slug)).size).toBe(31);
  });
  it('resolves dataset names case-insensitively and derives unknown ones', () => {
    expect(councilFor('Dun Laoghaire Rathdown County Council').slug).toBe('dun-laoghaire-rathdown');
    expect(councilFor('  cork county council ').slug).toBe('cork-county');
    const x = councilFor('Newtown City and County Council');
    expect(x.slug).toBe('newtown');
  });
});

describe('categorise', () => {
  const c = (description: string, extra: Partial<Parameters<typeof categorise>[0]> = {}) => categorise({ description, ...extra });
  it('tags common development types', () => {
    expect(c('Single storey extension to rear of dwelling')).toContain('extensions');
    expect(c('Construction of a new dwelling house, domestic garage and wastewater treatment system')).toEqual(expect.arrayContaining(['new-homes', 'outbuildings', 'wastewater']));
    expect(c('Construction of 45 residential units comprising 20 houses and 25 apartments')).toContain('housing-developments');
    expect(c('Construction of 45 residential units comprising 20 houses and 25 apartments')).not.toContain('new-homes');
    expect(c('Install 120 sq.m of solar PV panels on the roof of the agricultural shed')).toEqual(expect.arrayContaining(['renewable-energy', 'agricultural']));
    expect(c('Change of use from retail unit to café')).toEqual(expect.arrayContaining(['change-of-use', 'commercial']));
    expect(c('Erect a 24m telecommunications monopole with antennas')).toContain('telecoms');
    expect(c('Demolition of existing shed')).toEqual(expect.arrayContaining(['demolition', 'outbuildings']));
    expect(c('Works to a protected structure (RPS 123)')).toContain('protected-structures');
    expect(c('Permission for new vehicular entrance and driveway')).toContain('entrances-driveways');
  });
  it('uses dataset flags: one-off house, units, retention type', () => {
    expect(c('Dwelling', { oneOff: true })).toContain('new-homes');
    expect(c('Development', { units: 12 })).toContain('housing-developments');
    expect(c('Works as built', { appType: 'Retention' })).toContain('retention');
  });
  it('falls back to "other"', () => {
    expect(c('Something unusual entirely')).toEqual(['other']);
  });
});

describe('normalisation', () => {
  it('cleans application types and statuses from the national dataset', () => {
    expect(normaliseType('Permission                                        ')).toBe('Permission');
    expect(normaliseType('RETENTION')).toBe('Retention');
    expect(normaliseType('Permission for Retention')).toBe('Retention');
    expect(normaliseType('Permission and Retention   ')).toBe('Permission and retention');
    expect(normaliseType('OUTLINE PERMISSION')).toBe('Outline permission');
    expect(normaliseType('Part Vlll (public consultation)')).toBe('Part 8 (council development)');
    expect(normaliseType('')).toBeNull();
    expect(normaliseStatus('PRE_VALIDATION')).toBe('Pre validation');
    expect(normaliseStatus('INCOMPLETED APPLICATION')).toBe('Incomplete application');
  });
  it('classifies decisions', () => {
    expect(decisionOutcome('Grant permission')).toBe('granted');
    expect(decisionOutcome('Conditional')).toBe('granted');
    expect(decisionOutcome('Refuse permission')).toBe('refused');
    expect(decisionOutcome(null)).toBeNull();
  });
  it('normalises and finds Eircodes', () => {
    expect(normaliseEircode('f91r5p2')).toBe('F91 R5P2');
    expect(normaliseEircode('D6W1234')).toBe('D6W 1234');
    expect(normaliseEircode('XYZ 1234')).toBeNull();
    expect(findEircode('Knockatober, Ballygawley, Co. Sligo F91 R5P2')).toBe('F91 R5P2');
    expect(findEircode('no code here')).toBeNull();
  });
  it('slugifies application numbers and names', () => {
    expect(slugify('D24A/0123')).toBe('d24a-0123');
    expect(slugify('Dún Laoghaire & Rathdown')).toBe('dun-laoghaire-and-rathdown');
  });
  it('normalises every real fixture record and never keeps applicant fields', () => {
    const rows = (fixture as { features: { attributes: Record<string, unknown>; geometry: { x: number; y: number } }[] }).features.map(normaliseFeature);
    expect(rows.every(Boolean)).toBe(true);
    for (const r of rows) {
      expect(r!.content_hash).toMatch(/^[0-9a-f]{32}$/);
      expect(r!.categories.length).toBeGreaterThan(0);
      expect(JSON.stringify(r)).not.toMatch(/Applicant/);
      if (r!.lat !== null) { expect(r!.lat).toBeGreaterThan(51); expect(r!.lng).toBeLessThan(-5); }
      expect(r!.received_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
  it('drops records without an authority or number, and points outside Ireland', () => {
    expect(normaliseFeature({ attributes: { PlanningAuthority: 'Sligo County Council' } })).toBeNull();
    const r = normaliseFeature({ attributes: { PlanningAuthority: 'Sligo County Council', ApplicationNumber: '1', DevelopmentDescription: 'x' }, geometry: { x: 2.35, y: 48.85 } });
    expect(r!.lat).toBeNull();
  });
  it('hash is stable and changes with content', () => {
    const f = { attributes: { PlanningAuthority: 'Sligo County Council', ApplicationNumber: '1', DevelopmentDescription: 'x', ApplicationStatus: 'NEW APPLICATION' } };
    const a = normaliseFeature(f)!, b = normaliseFeature(f)!;
    const c = normaliseFeature({ attributes: { ...f.attributes, Decision: 'GRANT PERMISSION' } })!;
    expect(a.content_hash).toBe(b.content_hash);
    expect(c.content_hash).not.toBe(a.content_hash);
  });
});

describe('change detection', () => {
  const base = { status: 'New application', decision: null, fi_request_date: null, appeal_ref: null, appeal_status: null, appeal_decision: null, withdrawn_date: null };
  it('emits "new" for unseen applications', () => {
    expect(diffEvents(null, base).map((e) => e.kind)).toEqual(['new']);
  });
  it('emits decision / further info / appeal / withdrawn, and status only when nothing bigger changed', () => {
    expect(diffEvents(base, { ...base, decision: 'Grant permission', status: 'Decided' }).map((e) => e.kind)).toEqual(['decision']);
    expect(diffEvents(base, { ...base, fi_request_date: '2026-12-01' }).map((e) => e.kind)).toEqual(['further_info']);
    expect(diffEvents(base, { ...base, appeal_ref: 'ACP-123' }).map((e) => e.kind)).toEqual(['appeal']);
    expect(diffEvents(base, { ...base, withdrawn_date: '2026-12-01' }).map((e) => e.kind)).toEqual(['withdrawn']);
    expect(diffEvents(base, { ...base, status: 'Assessment period' }).map((e) => e.kind)).toEqual(['status']);
    expect(diffEvents(base, base)).toEqual([]);
  });
});

describe('observation deadline', () => {
  it('is the last day of the five weeks beginning on the received date', () => {
    expect(observationDeadline('2026-03-03')).toBe('2026-04-06');
    expect(observationDeadline('2026-06-01')).toBe('2026-07-05');
  });
  it('disregards 24 December to 1 January inclusive', () => {
    expect(isChristmasPeriod('2026-12-24')).toBe(true);
    expect(isChristmasPeriod('2027-01-01')).toBe(true);
    expect(isChristmasPeriod('2027-01-02')).toBe(false);
    // 2026-12-07 + 34 days = 2027-01-10; nine disregarded days push it to 2027-01-19.
    expect(observationDeadline('2026-12-07')).toBe('2027-01-19');
  });
  it('rejects bad input', () => {
    expect(observationDeadline(null)).toBeNull();
    expect(observationDeadline('07/12/2026')).toBeNull();
  });
  it('is two weeks for small-scale solar and heat pump applications (S.I. 274/2025)', () => {
    expect(observationDeadline('2026-03-03', 2)).toBe('2026-03-16');
    // 2026-12-15 to 12-23 is 9 days; 24 Dec–1 Jan is skipped; 5 more days end on 6 January.
    expect(observationDeadline('2026-12-15', 2)).toBe('2027-01-06');
  });
  it('flags descriptions that may have the two-week period, and shows both dates', () => {
    for (const d of ['Installation of 12 solar PV panels on the south-facing roof', 'Air to water heat pump to side of dwelling', 'Photovoltaic array on garage roof'])
      expect(maybeTwoWeekPeriod(d), d).toBe(true);
    for (const d of ['Single storey extension to rear', 'Ground source heat pump and borehole', '5 MW solar farm with battery storage', 'Solar park on 20 ha'])
      expect(maybeTwoWeekPeriod(d), d).toBe(false);
    expect(submissionDeadline('2026-03-03', 'Solar panels on roof')).toEqual({ date: '2026-03-16', weeks: 2, fiveWeeks: '2026-04-06' });
    expect(submissionDeadline('2026-03-03', 'Rear extension')).toEqual({ date: '2026-04-06', weeks: 5, fiveWeeks: '2026-04-06' });
    expect(submissionDeadline(null, 'Solar panels')).toBeNull();
  });
});

describe('alert matching', () => {
  const app: MatchableApp = { council_id: 5, categories: ['extensions'], description: 'Single storey extension and solar panels to rear of dwelling', address: '16 The Plains, Strandhill, Co. Sligo', residential_units: 0, floor_area: 20, lat: 54.27, lng: -8.6 };
  const none: AlertCriteria = { council_ids: [], categories: [], keywords: [], exclude_keywords: [], min_units: null, min_floor_area: null, center_lat: null, center_lng: null, radius_km: null };
  it('an empty alert matches everything', () => expect(compileAlert(none)(app)).toBe(true));
  it('filters by council and category', () => {
    expect(compileAlert({ ...none, council_ids: [5] })(app)).toBe(true);
    expect(compileAlert({ ...none, council_ids: [6] })(app)).toBe(false);
    expect(compileAlert({ ...none, categories: ['extensions', 'telecoms'] })(app)).toBe(true);
    expect(compileAlert({ ...none, categories: ['telecoms'] })(app)).toBe(false);
  });
  it('keywords: whole words, phrases, prefixes and exclusions, case-insensitive', () => {
    expect(compileAlert({ ...none, keywords: ['SOLAR'] })(app)).toBe(true);
    expect(compileAlert({ ...none, keywords: ['sol'] })(app)).toBe(false);
    expect(compileAlert({ ...none, keywords: ['sol*'] })(app)).toBe(true);
    expect(compileAlert({ ...none, keywords: ['single storey'] })(app)).toBe(true);
    expect(compileAlert({ ...none, keywords: ['strandhill'] })(app)).toBe(true);
    expect(compileAlert({ ...none, keywords: ['solar'], exclude_keywords: ['dwelling'] })(app)).toBe(false);
  });
  it('handles regex metacharacters in keywords safely', () => {
    expect(keywordRegex(['c++ (x)'])!.test('a c++ (x) b')).toBe(true);
    expect(() => keywordRegex(['[', '*', '\\'])).not.toThrow();
  });
  it('filters by size and radius', () => {
    expect(compileAlert({ ...none, min_units: 2 })(app)).toBe(false);
    expect(compileAlert({ ...none, min_floor_area: 10 })(app)).toBe(true);
    expect(compileAlert({ ...none, center_lat: 54.27, center_lng: -8.61, radius_km: 2 })(app)).toBe(true);
    expect(compileAlert({ ...none, center_lat: 53.35, center_lng: -6.26, radius_km: 50 })(app)).toBe(false);
    expect(compileAlert({ ...none, center_lat: 54.27, center_lng: -8.61, radius_km: 2 })({ ...app, lat: null, lng: null })).toBe(false);
  });
  it('distance is roughly right (Dublin–Cork ≈ 220 km)', () => {
    const d = distanceKm(53.3498, -6.2603, 51.8985, -8.4756);
    expect(d).toBeGreaterThan(215); expect(d).toBeLessThan(225);
  });
});

describe('helpers', () => {
  it('parses keyword lists', () => {
    expect(parseKeywords('solar, Solar ,heat pump\n x, battery storage')).toEqual(['solar', 'Solar', 'heat pump', 'battery storage']);
  });
  it('makes short titles', () => {
    expect(shortTitle('Permission for a single storey extension to rear')).toBe('A single storey extension to rear');
    expect(shortTitle('x'.repeat(200)).length).toBeLessThanOrEqual(91);
    expect(shortTitle('')).toBe('Planning application');
  });
});

describe('categorise — real descriptions from the national dataset', () => {
  const c = (d: string) => categorise({ description: d });
  it('handles plurals, "2no." counts, typos and Irish-language descriptions', () => {
    expect(c('Permission to 1) Construct side extensions 2) Replace windows and doors throughout')).toContain('extensions');
    expect(c('Alterations, additions and energy upgrade to include new front door location')).toContain('extensions');
    expect(c('the construction of 2no. 3 storey, semi-detached houses, associated parking')).toContain('housing-developments');
    expect(c('the construction of 2no. 3 storey, semi-detached houses, associated parking')).not.toContain('new-homes');
    expect(c('for the consruction of a single dwelling house, domestic garage, waste water effluent treatment unit, percolation area')).toEqual(expect.arrayContaining(['new-homes', 'outbuildings', 'wastewater']));
    expect(c('chun Teach nua cónaithe a thógáil chomh maith le Garáiste nua')).toEqual(expect.arrayContaining(['new-homes', 'outbuildings']));
    expect(c('the construction of advertising on the North elevation including an advertising billboard')).toContain('signage');
    expect(c('change of house type under previously granted permission')).toContain('new-homes');
    expect(c('1 no. single storey dwelling house with garage')).not.toContain('housing-developments');
    expect(c('Construction of 120 no. residential units')).toContain('housing-developments');
  });
});
