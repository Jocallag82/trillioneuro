// Pure planning-domain logic: councils, categories, normalisation of the national dataset,
// observation deadlines and alert matching. No I/O here, so every rule is unit-tested.
import crypto from 'node:crypto';

// ───────────────────────── Councils ─────────────────────────
export type CouncilDef = { name: string; slug: string; short: string; county: string };

/** The 31 Irish planning authorities, keyed by the exact name the national dataset uses. */
export const COUNCILS: CouncilDef[] = [
  ['Carlow County Council', 'carlow', 'Carlow', 'Carlow'],
  ['Cavan County Council', 'cavan', 'Cavan', 'Cavan'],
  ['Clare County Council', 'clare', 'Clare', 'Clare'],
  ['Cork City Council', 'cork-city', 'Cork City', 'Cork'],
  ['Cork County Council', 'cork-county', 'Cork County', 'Cork'],
  ['Donegal County Council', 'donegal', 'Donegal', 'Donegal'],
  ['Dublin City Council', 'dublin-city', 'Dublin City', 'Dublin'],
  ['Dun Laoghaire Rathdown County Council', 'dun-laoghaire-rathdown', 'Dún Laoghaire–Rathdown', 'Dublin'],
  ['Fingal County Council', 'fingal', 'Fingal', 'Dublin'],
  ['Galway City Council', 'galway-city', 'Galway City', 'Galway'],
  ['Galway County Council', 'galway-county', 'Galway County', 'Galway'],
  ['Kerry County Council', 'kerry', 'Kerry', 'Kerry'],
  ['Kildare County Council', 'kildare', 'Kildare', 'Kildare'],
  ['Kilkenny County Council', 'kilkenny', 'Kilkenny', 'Kilkenny'],
  ['Laois County Council', 'laois', 'Laois', 'Laois'],
  ['Leitrim County Council', 'leitrim', 'Leitrim', 'Leitrim'],
  ['Limerick County Council', 'limerick', 'Limerick', 'Limerick'],
  ['Longford County Council', 'longford', 'Longford', 'Longford'],
  ['Louth County Council', 'louth', 'Louth', 'Louth'],
  ['Mayo County Council', 'mayo', 'Mayo', 'Mayo'],
  ['Meath County Council', 'meath', 'Meath', 'Meath'],
  ['Monaghan County Council', 'monaghan', 'Monaghan', 'Monaghan'],
  ['Offaly County Council', 'offaly', 'Offaly', 'Offaly'],
  ['Roscommon County Council', 'roscommon', 'Roscommon', 'Roscommon'],
  ['Sligo County Council', 'sligo', 'Sligo', 'Sligo'],
  ['South Dublin County Council', 'south-dublin', 'South Dublin', 'Dublin'],
  ['Tipperary County Council', 'tipperary', 'Tipperary', 'Tipperary'],
  ['Waterford City and County Council', 'waterford', 'Waterford', 'Waterford'],
  ['Westmeath County Council', 'westmeath', 'Westmeath', 'Westmeath'],
  ['Wexford County Council', 'wexford', 'Wexford', 'Wexford'],
  ['Wicklow County Council', 'wicklow', 'Wicklow', 'Wicklow'],
].map(([name, slug, short, county]) => ({ name, slug, short, county }));

const COUNCIL_BY_NAME = new Map(COUNCILS.map((c) => [c.name.toLowerCase(), c]));

/** Resolve a council name from the dataset; unknown names get a derived definition rather than being dropped. */
export function councilFor(rawName: string): CouncilDef {
  const name = clean(rawName) || 'Unknown Planning Authority';
  const known = COUNCIL_BY_NAME.get(name.toLowerCase());
  if (known) return known;
  const short = name.replace(/\s+(City and County|County|City)?\s*Council$/i, '').trim() || name;
  return { name, slug: slugify(short), short, county: short.split(' ')[0] };
}

// ───────────────────────── Categories ─────────────────────────
export type Category = { slug: string; label: string; plural: string; who: string; test: (t: CatInput) => boolean };
type CatInput = { text: string; type: string; units: number; oneOff: boolean | null; floorArea: number };

const has = (re: RegExp) => (t: CatInput) => re.test(t.text);

const NUM2 = '(?:[2-9]|[1-9]\\d{1,3}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty)';
const MULTI_HOMES = new RegExp(`\\b${NUM2}\\s*(?:no\\.?|nos\\.?|number)?\\s*(?:[\\w-]+[\\s,]+){0,4}?(?:residential units|dwellings|houses|apartments|homes|duplex|townhouses)`);

export const CATEGORIES: Category[] = [
  { slug: 'extensions', label: 'Extension or alteration', plural: 'Extensions & alterations', who: 'builders, architects and kitchen, window and door suppliers',
    test: has(/\b(extension|extend|alteration|addition|attic conversion|dormer|porch|conservator|sunroom|sun room|renovat|refurbish|garage conversion|velux|roof ?light|energy upgrade|retrofit|s[ií]neadh)/) },
  { slug: 'new-homes', label: 'New one-off house', plural: 'New one-off houses', who: 'builders, engineers, timber-frame, well-drilling and wastewater firms',
    test: (t) => t.oneOff === true || (t.units <= 1 && !MULTI_HOMES.test(t.text) && (
      /\b(construct\w*|consruct\w*|erect\w*|build\w*|new|replacement|proposed)\b.{0,80}\b(dwelling|house|bungalow|home)\b/.test(t.text)
      || /\bchange of house type\b/.test(t.text) || /\bteach (nua|c[oó]naithe)/.test(t.text))) },
  { slug: 'housing-developments', label: 'Housing development', plural: 'Housing developments', who: 'developers, contractors, estate agents and suppliers',
    test: (t) => t.units >= 2 || /\b(large[- ]scale residential|strategic housing|lrd)\b/.test(t.text) || MULTI_HOMES.test(t.text) },
  { slug: 'commercial', label: 'Commercial', plural: 'Shops, offices & commercial', who: 'fit-out contractors, shopfitters, M&E and signage firms',
    test: has(/\b(shop|retail|office|restaurant|caf[eé]|takeaway|hotel|public house|pub|bar|commercial|warehouse|industrial|factory|business park|data cent(re|er)|petrol station|service station|car wash|gym|showroom|supermarket|guesthouse|b&b)s?\b/) },
  { slug: 'agricultural', label: 'Agricultural', plural: 'Farm buildings & agricultural', who: 'agricultural contractors, steel-frame and slatted-unit suppliers',
    test: has(/\b(agricultur|slatted|cattle|livestock|milking parlou?r|farm ?yard|farm building|poultry|piggery|stables|silage|calf|calving|dairy|slurry|hay ?barn|machinery shed|cubicle)/) },
  { slug: 'renewable-energy', label: 'Renewable energy', plural: 'Solar, wind & energy', who: 'solar PV, battery and grid-connection installers',
    test: has(/\b(solar|photovoltaic|pv (panel|array|farm|module)|wind (turbine|farm|energy)|battery (energy )?storage|bess\b|substation|anaerobic digest|heat pump|ev charg)/) },
  { slug: 'telecoms', label: 'Telecoms', plural: 'Telecoms masts & antennas', who: 'telecoms contractors and objectors',
    test: has(/\b(telecommunication|telecoms|mast|antenna|monopole|lattice tower|5g\b)/) },
  { slug: 'change-of-use', label: 'Change of use', plural: 'Changes of use', who: 'fit-out firms, agents and investors',
    test: has(/\bchange (of|the) use\b/) },
  { slug: 'demolition', label: 'Demolition', plural: 'Demolitions', who: 'demolition, groundworks and skip-hire firms',
    test: has(/\bdemoli(tion|sh)/) },
  { slug: 'retention', label: 'Retention', plural: 'Retention applications', who: 'architects, planning consultants and neighbours',
    test: (t) => /retention/.test(t.type) || /\bretention\b|\bretain\b/.test(t.text) },
  { slug: 'protected-structures', label: 'Protected structure', plural: 'Protected structures', who: 'conservation architects and specialist builders',
    test: has(/\bprotected structure|architectural conservation area|\brps (no|ref)/) },
  { slug: 'community', label: 'Community & public', plural: 'Schools, healthcare & community', who: 'contractors, suppliers and local groups',
    test: (t) => /part (8|viii|vlll)/.test(t.type) || /\b(school|classroom|hospital|nursing home|primary care|creche|childcare|community (centre|hall|building)|sports|pitch|playground|church|library|greenway|clubhouse)/.test(t.text) },
  { slug: 'outbuildings', label: 'Garage, shed or garden room', plural: 'Garages, sheds & garden rooms', who: 'shed, garage and garden-room suppliers',
    test: has(/\b(garage|shed|outbuilding|garden room|home office|store ?room|storage building|workshop|boathouse|gar[aá]iste)/) },
  { slug: 'entrances-driveways', label: 'Entrance or driveway', plural: 'Entrances & driveways', who: 'groundworks, paving and gate firms',
    test: has(/\b(entrance|driveway|vehicular access|dished kerb|gates?\b|boundary wall|piers\b)/) },
  { slug: 'wastewater', label: 'Wastewater treatment', plural: 'Wastewater & septic systems', who: 'wastewater-system installers and site assessors',
    test: has(/\b(wastewater|waste water|septic tank|percolation|polishing filter|effluent|treatment (system|unit|plant)|soil polishing)/) },
  { slug: 'signage', label: 'Signage & advertising', plural: 'Signage & advertising', who: 'sign makers and outdoor advertising firms',
    test: has(/\b(signage|signs?\b|advertis|billboard|illuminated (sign|panel)|digital display)/) },
];

export const CATEGORY_BY_SLUG = new Map(CATEGORIES.map((c) => [c.slug, c]));
export const OTHER_CATEGORY = 'other';

export function categorise(input: { description: string; appType?: string | null; units?: number | null; oneOff?: boolean | null; floorArea?: number | null }): string[] {
  const t: CatInput = {
    text: ` ${(input.description || '').toLowerCase().replace(/\s+/g, ' ')} `,
    type: (input.appType || '').toLowerCase(),
    units: Number(input.units) || 0,
    oneOff: input.oneOff ?? null,
    floorArea: Number(input.floorArea) || 0,
  };
  const out = CATEGORIES.filter((c) => c.test(t)).map((c) => c.slug);
  // A housing scheme is not also a "one-off house".
  if (out.includes('housing-developments')) {
    const i = out.indexOf('new-homes');
    if (i >= 0 && t.oneOff !== true) out.splice(i, 1);
  }
  return out.length ? out : [OTHER_CATEGORY];
}

// ───────────────────────── Normalisation ─────────────────────────
export type SourceFeature = { attributes: Record<string, unknown>; geometry?: { x?: number; y?: number } | null };

export type NormalisedApp = {
  council: CouncilDef;
  app_number: string;
  slug: string;
  description: string;
  address: string;
  eircode: string | null;
  lat: number | null;
  lng: number | null;
  status: string | null;
  app_type: string | null;
  decision: string | null;
  land_use: string | null;
  categories: string[];
  site_area: number | null;
  floor_area: number | null;
  residential_units: number | null;
  one_off_house: boolean | null;
  received_date: string | null;
  decision_due_date: string | null;
  decision_date: string | null;
  grant_date: string | null;
  expiry_date: string | null;
  withdrawn_date: string | null;
  fi_request_date: string | null;
  fi_received_date: string | null;
  appeal_ref: string | null;
  appeal_status: string | null;
  appeal_decision: string | null;
  appeal_decision_date: string | null;
  link: string | null;
  content_hash: string;
};

/** Fields requested from the national dataset. Applicant name and address fields are deliberately excluded. */
export const SOURCE_FIELDS = [
  'PlanningAuthority', 'ApplicationNumber', 'DevelopmentDescription', 'DevelopmentAddress', 'DevelopmentPostcode',
  'ApplicationStatus', 'ApplicationType', 'Decision', 'LandUseCode', 'AreaofSite', 'NumResidentialUnits', 'OneOffHouse',
  'FloorArea', 'ReceivedDate', 'WithdrawnDate', 'DecisionDate', 'DecisionDueDate', 'GrantDate', 'ExpiryDate',
  'AppealRefNumber', 'AppealStatus', 'AppealDecision', 'AppealDecisionDate', 'FIRequestDate', 'FIRecDate', 'LinkAppDetails',
];

export function clean(v: unknown, max = 5000): string {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[ \t\r\f\v]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

const NULLISH = new Set(['', 'n/a', 'na', 'null', 'none', '-', '0']);
function nullable(v: unknown, max = 500): string | null {
  const s = clean(v, max);
  return NULLISH.has(s.toLowerCase()) ? null : s;
}

export function sentenceCase(s: string | null): string | null {
  if (!s) return null;
  const t = s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const lower = t.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function normaliseType(raw: unknown): string | null {
  const t = (nullable(raw, 150) || '').toLowerCase();
  if (!t) return null;
  // "Permission and retention" is two things; "Retention permission" / "Permission for retention" / "Retention (STL)" is one.
  if (/permission\s*(and|&|\+)\s*retention|retention\s*(and|&|\+)\s*permission/.test(t)) return 'Permission and retention';
  if (t.includes('retention')) return 'Retention';
  if (t.startsWith('outline')) return 'Outline permission';
  if (/^large[- ]?(scale )?residential development/.test(t)) return 'Large-scale residential development';
  if (t.includes('extension of duration')) return 'Extension of duration';
  if (/part (viii|vlll|8)\b/.test(t)) return 'Part 8 (council development)';
  if (t.startsWith('section 5')) return 'Section 5 declaration';
  if (t === 'permission' || t === 'full permission') return 'Permission';
  return sentenceCase(t);
}

export function normaliseStatus(raw: unknown): string | null {
  const t = (nullable(raw, 200) || '').toLowerCase().replace(/_/g, ' ');
  if (!t) return null;
  if (t === 'incompleted application') return 'Incomplete application';
  return sentenceCase(t);
}

export function normaliseDecision(raw: unknown): string | null {
  const t = nullable(raw, 300);
  if (!t) return null;
  return sentenceCase(t);
}

/** Broad outcome of a decision string, for badges and filters. */
export function decisionOutcome(decision: string | null): 'granted' | 'refused' | 'other' | null {
  if (!decision) return null;
  const d = decision.toLowerCase();
  if (/refus/.test(d)) return 'refused';
  if (/grant|conditional|approv|permit/.test(d)) return 'granted';
  return 'other';
}

function toDate(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Date.parse(String(v));
  if (!Number.isFinite(n)) return null;
  const d = new Date(n);
  const y = d.getUTCFullYear();
  if (y < 1990 || y > 2100) return null;
  return d.toISOString().slice(0, 10);
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null;
}

export function normaliseEircode(input: string | null | undefined): string | null {
  if (!input) return null;
  const c = input.toUpperCase().replace(/\s+/g, '');
  if (!/^[AC-FHKNPRTV-Y][0-9]{2}[0-9AC-FHKNPRTV-Y]{4}$/.test(c) && !/^D6W[0-9AC-FHKNPRTV-Y]{4}$/.test(c)) return null;
  return `${c.slice(0, 3)} ${c.slice(3)}`;
}

const EIRCODE_IN_TEXT = /\b([AC-FHKNPRTV-Y][0-9]{2}|D6W)\s?([0-9AC-FHKNPRTV-Y]{4})\b/;
export function findEircode(...texts: (string | null | undefined)[]): string | null {
  for (const t of texts) {
    const m = t ? EIRCODE_IN_TEXT.exec(t.toUpperCase()) : null;
    if (m) {
      const e = normaliseEircode(m[1] + m[2]);
      if (e) return e;
    }
  }
  return null;
}

export function safeLink(v: unknown): string | null {
  const s = nullable(v, 500);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Ireland (incl. islands) bounding box. Points outside are treated as missing. */
export function inIreland(lat: number, lng: number) {
  return lat > 51.2 && lat < 55.6 && lng > -10.8 && lng < -5.3;
}

export function slugify(s: string, max = 70): string {
  return s
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

export function normaliseFeature(f: SourceFeature): NormalisedApp | null {
  const a = f.attributes || {};
  const appNumber = clean(a.ApplicationNumber, 50);
  const authority = clean(a.PlanningAuthority, 100);
  if (!appNumber || !authority) return null;
  const council = councilFor(authority);
  const description = clean(a.DevelopmentDescription, 6000);
  const address = clean(a.DevelopmentAddress, 600).replace(/\s+,/g, ',').replace(/,(?=\S)/g, ', ');
  const appType = normaliseType(a.ApplicationType);
  const units = a.NumResidentialUnits === null || a.NumResidentialUnits === undefined ? null : Math.max(0, Math.trunc(Number(a.NumResidentialUnits) || 0));
  const oneOffRaw = clean(a.OneOffHouse, 50).toLowerCase();
  const oneOff = ['y', 'yes', 'single house', 'true'].includes(oneOffRaw) ? true : ['n', 'no', 'false'].includes(oneOffRaw) ? false : null;
  const floorArea = toNum(a.FloorArea);
  let lat: number | null = null, lng: number | null = null;
  const g = f.geometry;
  if (g && typeof g.x === 'number' && typeof g.y === 'number' && inIreland(g.y, g.x)) {
    lat = Math.round(g.y * 1e6) / 1e6;
    lng = Math.round(g.x * 1e6) / 1e6;
  }
  const row = {
    council,
    app_number: appNumber,
    slug: slugify(appNumber, 50) || 'application',
    description,
    address,
    eircode: normaliseEircode(nullable(a.DevelopmentPostcode, 50)) ?? findEircode(address, description),
    lat, lng,
    status: normaliseStatus(a.ApplicationStatus),
    app_type: appType,
    decision: normaliseDecision(a.Decision),
    land_use: nullable(a.LandUseCode, 100),
    categories: categorise({ description, appType, units, oneOff, floorArea }),
    site_area: toNum(a.AreaofSite),
    floor_area: floorArea,
    residential_units: units,
    one_off_house: oneOff,
    received_date: toDate(a.ReceivedDate),
    decision_due_date: toDate(a.DecisionDueDate),
    decision_date: toDate(a.DecisionDate),
    grant_date: toDate(a.GrantDate),
    expiry_date: toDate(a.ExpiryDate),
    withdrawn_date: toDate(a.WithdrawnDate),
    fi_request_date: toDate(a.FIRequestDate),
    fi_received_date: toDate(a.FIRecDate),
    appeal_ref: nullable(a.AppealRefNumber, 80),
    appeal_status: sentenceCase(nullable(a.AppealStatus, 300)),
    appeal_decision: sentenceCase(nullable(a.AppealDecision, 300)),
    appeal_decision_date: toDate(a.AppealDecisionDate),
    link: safeLink(a.LinkAppDetails),
  };
  return { ...row, content_hash: contentHash(row) };
}

// Fixed key order, so the fingerprint doesn't depend on how a row object was built.
const HASH_KEYS = ['app_number', 'slug', 'description', 'address', 'eircode', 'lat', 'lng', 'status', 'app_type', 'decision', 'land_use',
  'categories', 'site_area', 'floor_area', 'residential_units', 'one_off_house', 'received_date', 'decision_due_date', 'decision_date',
  'grant_date', 'expiry_date', 'withdrawn_date', 'fi_request_date', 'fi_received_date', 'appeal_ref', 'appeal_status', 'appeal_decision',
  'appeal_decision_date', 'link'] as const;

/** Fingerprint of everything stored about an application; a row is only rewritten when it changes. */
export function contentHash(row: Omit<NormalisedApp, 'content_hash'> & { content_hash?: string }): string {
  const o: Record<string, unknown> = { c: row.council.name };
  for (const k of HASH_KEYS) o[k] = row[k];
  return crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 32);
}

// ───────────────────────── Change detection ─────────────────────────
export type EventKind = 'new' | 'status' | 'decision' | 'further_info' | 'appeal' | 'withdrawn';
type Comparable = Pick<NormalisedApp, 'status' | 'decision' | 'fi_request_date' | 'appeal_ref' | 'appeal_status' | 'appeal_decision' | 'withdrawn_date'>;

export function diffEvents(prev: Comparable | null, next: Comparable): { kind: EventKind; old_value: string | null; new_value: string | null }[] {
  if (!prev) return [{ kind: 'new', old_value: null, new_value: next.status }];
  const ev: { kind: EventKind; old_value: string | null; new_value: string | null }[] = [];
  if (next.decision && next.decision !== prev.decision) ev.push({ kind: 'decision', old_value: prev.decision, new_value: next.decision });
  if (next.withdrawn_date && !prev.withdrawn_date) ev.push({ kind: 'withdrawn', old_value: null, new_value: next.withdrawn_date });
  if (next.fi_request_date && next.fi_request_date !== prev.fi_request_date) ev.push({ kind: 'further_info', old_value: prev.fi_request_date, new_value: next.fi_request_date });
  const appealNow = [next.appeal_ref, next.appeal_status, next.appeal_decision].filter(Boolean).join(' · ');
  const appealPrev = [prev.appeal_ref, prev.appeal_status, prev.appeal_decision].filter(Boolean).join(' · ');
  if (appealNow && appealNow !== appealPrev) ev.push({ kind: 'appeal', old_value: appealPrev || null, new_value: appealNow });
  if (!ev.length && next.status && next.status !== prev.status) ev.push({ kind: 'status', old_value: prev.status, new_value: next.status });
  return ev;
}

export const EVENT_LABEL: Record<EventKind, string> = {
  new: 'New application',
  status: 'Status changed',
  decision: 'Decision made',
  further_info: 'Further information requested',
  appeal: 'Appeal update',
  withdrawn: 'Withdrawn',
};

// Observation deadline helpers live in a client-safe module (no node:crypto) and are re-exported here.
export { observationDeadline, submissionDeadline, maybeTwoWeekPeriod, isChristmasPeriod, daysBetween } from './planning-dates';

// ───────────────────────── Geo ─────────────────────────
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371.0088;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ───────────────────────── Alert matching ─────────────────────────
export type AlertCriteria = {
  council_ids: number[];
  categories: string[];
  keywords: string[];
  exclude_keywords: string[];
  min_units: number | null;
  min_floor_area: number | null;
  center_lat: number | null;
  center_lng: number | null;
  radius_km: number | null;
};

export type MatchableApp = {
  council_id: number;
  categories: string[];
  description: string;
  address: string;
  residential_units: number | null;
  floor_area: number | null;
  lat: number | null;
  lng: number | null;
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Keywords are case-insensitive whole words or phrases; a trailing * matches word prefixes (e.g. "solar*"). */
export function keywordRegex(keywords: string[]): RegExp | null {
  const parts = keywords
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean)
    .map((k) => (k.endsWith('*') ? `${escapeRe(k.slice(0, -1).trim())}\\w*` : escapeRe(k)).replace(/\\ |\s+/g, '\\s+'));
  if (!parts.length) return null;
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${parts.join('|')})(?=$|[^\\p{L}\\p{N}])`, 'iu');
}

export function compileAlert(a: AlertCriteria) {
  const include = keywordRegex(a.keywords);
  const exclude = keywordRegex(a.exclude_keywords);
  const councils = new Set(a.council_ids.map(Number));
  const cats = new Set(a.categories);
  const radius = a.radius_km && a.center_lat !== null && a.center_lng !== null ? Number(a.radius_km) : null;
  return (app: MatchableApp): boolean => {
    if (councils.size && !councils.has(Number(app.council_id))) return false;
    if (cats.size && !app.categories.some((c) => cats.has(c))) return false;
    if (a.min_units && (app.residential_units ?? 0) < a.min_units) return false;
    if (a.min_floor_area && (Number(app.floor_area) || 0) < Number(a.min_floor_area)) return false;
    if (radius !== null) {
      if (app.lat === null || app.lng === null) return false;
      if (distanceKm(a.center_lat!, a.center_lng!, app.lat, app.lng) > radius) return false;
    }
    const text = `${app.description}\n${app.address}`;
    if (include && !include.test(text)) return false;
    if (exclude && exclude.test(text)) return false;
    return true;
  };
}

export function matchesAlert(a: AlertCriteria, app: MatchableApp): boolean {
  return compileAlert(a)(app);
}

/** Split a comma/newline separated keyword field into a clean, bounded list. */
export function parseKeywords(raw: string, max = 20): string[] {
  return Array.from(new Set(raw.split(/[,\n;]+/).map((s) => s.trim().replace(/\s+/g, ' ').slice(0, 60)).filter((s) => s.length >= 2))).slice(0, max);
}

/** A readable one-line title for an application, derived from its description. */
export function shortTitle(description: string, max = 90): string {
  let t = description.replace(/\s+/g, ' ').trim();
  t = t.replace(/^(we,?\s.*?\bintend to apply for\b\s*|(the )?(planning )?permission (is sought )?for\s*|(full )?permission for\s*|(the )?development (will )?consists? of:?\s*|retention (permission )?(of|for)\s*)/i, (m) => (/^retention/i.test(m) ? 'Retention of ' : ''));
  t = t.replace(/^(the|a|an)\s+/i, (m) => m);
  if (!t) return 'Planning application';
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length <= max) return t.replace(/[.,;:\s]+$/, '');
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[.,;:\s]+$/, '')}…`;
}
