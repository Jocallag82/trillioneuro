// Dublin City Council's statutory weekly planning lists (dublincity.ie, "This Week's Planning
// Applications and Decisions"): one Word document per administrative area per week, listing
// applications received, decisions, appeals notified and appeals decided.
//
// Dublin City stopped reporting to the national dataset after 30 July 2026, so these lists are how
// its applications stay current. Applicant names are dropped while parsing and never stored. Rows
// already loaded from the national dataset are enriched, never replaced: descriptive fields are only
// filled when missing, and an application's status never moves backwards.
import crypto from 'node:crypto';
import type postgres from 'postgres';
import { docxParagraphs, docxText, readZipEntry, type Run } from './docx';
import { COLS, NOTHING_KNOWN, councilIds, refreshCouncilStats, upsertApps, type Comparable } from './ingest';
import { categorise, clean, contentHash, councilFor, findEircode, normaliseDecision, normaliseType, slugify, type NormalisedApp } from './planning';

type Sql = postgres.Sql<Record<string, never>>;

export const DCC_COUNCIL = 'Dublin City Council';
export const DCC_LISTS_URL = 'https://www.dublincity.ie/planning-and-land-use/find-planning-application/weeks-planning-applications-and-decisions';
export const SOURCE_UA = 'Planwatch.ie data sync (+https://planwatch.ie/data-sources)';

// ───────────────────────── Parsing ─────────────────────────
export type DccSection = 'received' | 'decision' | 'appeal_notified' | 'appeal_decided';

export type DccRecord = {
  section: DccSection;
  area: string | null;
  appNumber: string;
  appType: string | null;
  location: string;
  proposal: string;
  registrationDate: string | null;
  decision: string | null;
  decisionDate: string | null;
  appealType: string | null;
  appealDecision: string | null;
  appealDecisionDate: string | null;
  additionalInfo: string | null;
};

export type DccList = { weekStart: string | null; weekEnd: string | null; records: DccRecord[]; unreadable: number };

const SECTION_OF: Record<string, DccSection> = {
  commercial: 'received', domestic: 'received', decisions: 'decision', 'appeals notified': 'appeal_notified', 'appeals decided': 'appeal_decided',
};
// "Applicant" is recognised so its value is discarded, never stored.
type RequiredText = 'appNumber' | 'location' | 'proposal';
type OptionalText = 'area' | 'appType' | 'decision' | 'appealType' | 'appealDecision' | 'additionalInfo';
type DateField = 'registrationDate' | 'decisionDate' | 'appealDecisionDate';
type Field = RequiredText | OptionalText | DateField;
const FIELD_OF: Record<string, Field | 'applicant'> = {
  'area': 'area', 'application number': 'appNumber', 'application type': 'appType', 'applicant': 'applicant', 'location': 'location',
  'registration date': 'registrationDate', 'additional information': 'additionalInfo', 'proposal': 'proposal', 'decision': 'decision',
  'decision date': 'decisionDate', 'appeal type': 'appealType', 'appeal decision': 'appealDecision', 'appeal decision date': 'appealDecisionDate',
};

const LABELS_LONGEST_FIRST = Object.keys(FIELD_OF).sort((a, b) => b.length - a.length);

/** "Area 1 COMMERCIAL". Headings are sometimes split over two paragraphs ("Area 4", then "Appeals Decided")
 *  or lack the area, so a section name standing alone also counts. */
function sectionHeading(text: string): { section: DccSection; rest: string } | null {
  const m = /^(area\s*\d+\s+)?(commercial|domestic|decisions|appeals notified|appeals decided)(?:\s+(.*))?$/i.exec(text);
  if (!m || (!m[1] && m[3])) return null;
  return { section: SECTION_OF[m[2].toLowerCase()], rest: (m[3] ?? '').trim() };
}

/** dd/mm/yyyy (stray characters such as "@" tolerated) → yyyy-mm-dd, or null. */
export function dmy(s: string | null | undefined): string | null {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s ?? '');
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  if (y < 1990 || y > 2100 || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

type Line = { label: string; value: string };

/** Splits a record's runs into "Label<tabs>value" lines: labels are the bold text that starts a line. */
function lines(paragraphs: Run[][]): Line[] {
  const out: Line[] = [];
  for (const para of paragraphs) {
    let label = '', value = '', labelPhase = true;
    const end = () => {
      const l = label.replace(/\s+/g, ' ').trim().replace(/:$/, '').trim();
      const v = value.replace(/\s+/g, ' ').trim().replace(/^:\s*/, '');
      if (l) out.push({ label: l, value: v });
      else if (v && out.length) out[out.length - 1].value += ` ${v}`;
      label = ''; value = ''; labelPhase = true;
    };
    for (const run of para) {
      for (const piece of run.text.split(/(\n)/)) {
        if (piece === '\n') { end(); continue; }
        if (!piece) continue;
        if (!piece.trim()) { if (labelPhase) { if (label) label += ' '; } else value += ' '; continue; }
        if (labelPhase && run.bold) label += piece;
        else { labelPhase = false; value += piece; }
      }
    }
    end();
  }
  return out;
}

function toRecord(section: DccSection, ls: Line[]): DccRecord | null {
  const r: DccRecord = {
    section, area: null, appNumber: '', appType: null, location: '', proposal: '', registrationDate: null,
    decision: null, decisionDate: null, appealType: null, appealDecision: null, appealDecisionDate: null, additionalInfo: null,
  };
  let last: Field | null = null;
  for (const line of ls) {
    let { label, value } = line;
    let f = FIELD_OF[label.toLowerCase()];
    if (!f) {
      // A whole line in bold ("Proposal: …"): split the known label from its value.
      const known = LABELS_LONGEST_FIRST.find((l) => label.toLowerCase().startsWith(l) && /^[\s:]/.test(label.slice(l.length)));
      if (known) {
        value = `${label.slice(known.length).replace(/^[\s:]+/, '')} ${value}`.trim();
        label = known;
        f = FIELD_OF[known];
      }
    }
    if (!f) {
      // Not a field label (e.g. bold words inside a proposal): keep the text with the previous field.
      if (last === 'proposal' || last === 'location') r[last] = `${r[last]} ${label} ${value}`.trim();
      continue;
    }
    if (f === 'applicant') { last = null; continue; }
    last = f;
    if (f === 'registrationDate' || f === 'decisionDate' || f === 'appealDecisionDate') r[f] = dmy(value);
    else if (f === 'location' || f === 'proposal' || f === 'appNumber') r[f] = value;
    else r[f as OptionalText] = value || null;
  }
  if (!r.appNumber) return null;
  r.section = sectionFromFields(r);
  return r;
}

/** Each list has its own fields, so they say which list a record belongs to. They win over the heading
 *  when the two disagree, e.g. a decision added under "Appeals Decided" as an amendment to an earlier week. */
function sectionFromFields(r: DccRecord): DccSection {
  if (r.appealDecision || r.appealDecisionDate) return 'appeal_decided';
  if (r.appealType) return 'appeal_notified';
  if (r.decision || r.decisionDate) return 'decision';
  if (r.registrationDate) return 'received';
  return r.section;
}

/** Parses one weekly list (the document.xml of the .docx). */
export function parseDccList(documentXml: string, onUnreadable?: (lines: { label: string; value: string }[]) => void): DccList {
  const paras = docxParagraphs(documentXml);
  const out: DccList = { weekStart: null, weekEnd: null, records: [], unreadable: 0 };
  let section: DccSection | null = null;
  let cur: Run[][] = [];
  const flush = () => {
    if (section && cur.length) {
      const ls = lines(cur);
      if (ls.length) {
        const rec = toRecord(section, ls);
        if (rec) out.records.push(rec);
        else { out.unreadable++; onUnreadable?.(ls); }
      }
    }
    cur = [];
  };
  for (const p of paras) {
    const text = docxText(p).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (!out.weekStart) {
      const w = /^\(?\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*-\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*\)?$/.exec(text);
      if (w) { out.weekStart = dmy(w[1]); out.weekEnd = dmy(w[2]); continue; }
    }
    const h = sectionHeading(text);
    if (h) {
      flush();
      section = h.section;
      // Usually the heading stands alone; sometimes "None" or the first entry shares its paragraph.
      if (h.rest && !/^none$/i.test(h.rest)) cur.push(p);
      continue;
    }
    if (/^area\s*\d+$/i.test(text)) { flush(); continue; } // first half of a split heading
    if (/^none$/i.test(text)) continue; // an empty section
    if (/^_{5,}$/.test(text)) { flush(); continue; }
    // Repeated notices and headings between areas end the current section.
    if (/^(WEEKLY PLANNING LISTS|PLANNING INFORMATION SESSIONS)$/i.test(text)) { flush(); section = null; continue; }
    if (section) cur.push(p);
  }
  flush();
  return out;
}

/** Links to the weekly list documents on the council's page, newest first as listed, same site only. */
export function listDocLinks(html: string, pageUrl: string): string[] {
  const base = new URL(pageUrl);
  const seen = new Set<string>();
  for (const m of html.matchAll(/href="([^"]+\.docx)"/gi)) {
    try {
      const u = new URL(m[1].replace(/&amp;/g, '&'), base);
      if (u.origin === base.origin) seen.add(u.toString());
    } catch { /* ignore malformed links */ }
  }
  return [...seen];
}

// ───────────────────────── Mapping ─────────────────────────
export type DccPatch = {
  /** Where the application was first seen; only 'received' counts as a new application. */
  origin: DccSection | 'fi_received';
  app_number: string;
  description: string;
  address: string;
  app_type: string | null;
  received_date?: string;
  status?: string;
  decision?: string;
  decision_date?: string;
  fi_request_date?: string;
  fi_received_date?: string;
  withdrawn_date?: string;
  appeal_status?: string;
  appeal_decision?: string;
  appeal_decision_date?: string;
};

const STATUS_RANK: Record<string, number> = {
  'registered application': 1, 'new application': 1, 'decision notice issued': 3, 'decision appealed': 4, 'appeal decided': 5,
};
const rank = (s: string | null | undefined) => STATUS_RANK[(s ?? '').toLowerCase()] ?? 1;

/** Section 5 declarations and social housing exemption certificates are listed too, with their own
 *  numbering (e.g. 0413/26); they are not planning applications. */
export function isNotAnApplication(r: Pick<DccRecord, 'appType' | 'proposal'>): boolean {
  return /section\s*(5|96)\b|exemption cert/i.test(r.appType ?? '') || /^\s*EXPP\s*:/i.test(r.proposal);
}

export function recordToPatch(r: DccRecord): DccPatch | null {
  if (isNotAnApplication(r)) return null;
  const app_number = clean(r.appNumber, 50);
  if (!app_number) return null;
  const p: DccPatch = {
    origin: r.section,
    app_number,
    description: clean(r.proposal, 6000),
    address: clean(r.location, 600).replace(/\s+,/g, ',').replace(/,(?=\S)/g, ', '),
    app_type: normaliseType(r.appType),
  };
  if (r.section === 'received') {
    if (/(additional|further) information received/i.test(r.additionalInfo ?? '')) {
      // A reply to a further-information request, listed with the date the reply was registered.
      p.origin = 'fi_received';
      if (r.registrationDate) p.fi_received_date = r.registrationDate;
    } else {
      if (r.registrationDate) p.received_date = r.registrationDate;
      p.status = 'Registered application';
    }
  } else if (r.section === 'decision') {
    const d = (r.decision ?? '').toLowerCase();
    // Procedural steps, not decisions: more time to reply to a request, revised drawings.
    if (!d || /ext(ension)?\.? of time|article\s*35|revised drawings/.test(d)) return null;
    if (/further information|additional information|clarification/.test(d)) {
      if (!r.decisionDate) return null;
      p.fi_request_date = r.decisionDate;
    } else {
      p.decision = normaliseDecision(r.decision) ?? undefined;
      if (r.decisionDate) p.decision_date = r.decisionDate;
      p.status = 'Decision notice issued';
      if (/withdraw/.test(d) && r.decisionDate) p.withdrawn_date = r.decisionDate;
    }
  } else if (r.section === 'appeal_notified') {
    p.status = 'Decision appealed';
    p.appeal_status = r.appealType ? `Appeal lodged (${r.appealType.toLowerCase()})` : 'Appeal lodged';
  } else {
    p.status = 'Appeal decided';
    p.appeal_status = 'Appeal decided';
    if (r.appealDecision) p.appeal_decision = normaliseDecision(r.appealDecision) ?? undefined;
    if (r.appealDecisionDate) p.appeal_decision_date = r.appealDecisionDate;
  }
  return p;
}

type Stored = Omit<NormalisedApp, 'council' | 'slug' | 'content_hash'> & { content_hash: string };

/** Applies a patch to what is stored (or to nothing, for a new application). Pure. */
export function mergePatch(council: NormalisedApp['council'], before: Stored | null, p: DccPatch): NormalisedApp {
  const b: Stored = before ?? {
    app_number: p.app_number, description: '', address: '', eircode: null, lat: null, lng: null, status: null, app_type: null,
    decision: null, land_use: null, categories: [], site_area: null, floor_area: null, residential_units: null, one_off_house: null,
    received_date: null, decision_due_date: null, decision_date: null, grant_date: null, expiry_date: null, withdrawn_date: null,
    fi_request_date: null, fi_received_date: null, appeal_ref: null, appeal_status: null, appeal_decision: null, appeal_decision_date: null,
    link: null, content_hash: '',
  };
  const description = b.description || p.description;
  const address = b.address || p.address;
  const app_type = b.app_type ?? p.app_type;
  const row: Omit<NormalisedApp, 'content_hash'> = {
    council,
    app_number: b.app_number,
    slug: slugify(b.app_number, 50) || 'application',
    description,
    address,
    eircode: b.eircode ?? findEircode(address, description),
    lat: b.lat, lng: b.lng,
    status: p.status && (!b.status || rank(p.status) > rank(b.status)) ? p.status : b.status,
    app_type,
    decision: p.decision ?? b.decision,
    land_use: b.land_use,
    categories: before && before.description === description && before.app_type === app_type && before.categories.length
      ? before.categories
      : categorise({ description, appType: app_type, units: b.residential_units, oneOff: b.one_off_house, floorArea: b.floor_area }),
    site_area: b.site_area, floor_area: b.floor_area, residential_units: b.residential_units, one_off_house: b.one_off_house,
    received_date: b.received_date ?? p.received_date ?? null,
    decision_due_date: b.decision_due_date,
    decision_date: p.decision_date ?? b.decision_date,
    grant_date: b.grant_date, expiry_date: b.expiry_date,
    withdrawn_date: p.withdrawn_date ?? b.withdrawn_date,
    fi_request_date: p.fi_request_date ?? b.fi_request_date,
    fi_received_date: p.fi_received_date ?? b.fi_received_date,
    appeal_ref: b.appeal_ref,
    appeal_status: p.appeal_status && !(p.origin === 'appeal_notified' && (b.appeal_decision || rank(b.status) > rank('Decision appealed'))) ? p.appeal_status : b.appeal_status,
    appeal_decision: p.appeal_decision ?? b.appeal_decision,
    appeal_decision_date: p.appeal_decision_date ?? b.appeal_decision_date,
    link: b.link,
  };
  return { ...row, content_hash: contentHash(row) };
}

// ───────────────────────── Storage ─────────────────────────
async function loadStored(sql: Sql, councilId: number, numbers: string[]): Promise<Map<string, Stored>> {
  if (!numbers.length) return new Map();
  const rows = await sql<Stored[]>`
    select app_number, description, address, eircode, lat::float8 lat, lng::float8 lng, status, app_type, decision, land_use, categories,
           site_area::float8 site_area, floor_area::float8 floor_area, residential_units, one_off_house,
           received_date::text received_date, decision_due_date::text decision_due_date, decision_date::text decision_date,
           grant_date::text grant_date, expiry_date::text expiry_date, withdrawn_date::text withdrawn_date,
           fi_request_date::text fi_request_date, fi_received_date::text fi_received_date, appeal_ref, appeal_status, appeal_decision,
           appeal_decision_date::text appeal_decision_date, link, content_hash
    from applications where council_id = ${councilId} and app_number in ${sql(numbers)}`;
  return new Map(rows.map((r) => [r.app_number, r]));
}

const sameStored = (a: Stored, b: NormalisedApp) =>
  COLS.every((c) => c === 'council_id' || c === 'content_hash' || JSON.stringify((a as Record<string, unknown>)[c] ?? null) === JSON.stringify((b as Record<string, unknown>)[c] ?? null));

/** Applies one list's patches in order and writes what changed. */
export async function applyDccPatches(sql: Sql, patches: DccPatch[]) {
  const council = councilFor(DCC_COUNCIL);
  const id = (await councilIds(sql, [council])).get(council.name)!;
  const stored = await loadStored(sql, id, [...new Set(patches.map((p) => p.app_number))]);
  const origin = new Map<string, DccPatch['origin']>();
  const touched = new Map<string, NormalisedApp>();
  for (const p of patches) {
    const before = touched.get(p.app_number);
    const base: Stored | null = before ? { ...before, content_hash: before.content_hash } : stored.get(p.app_number) ?? null;
    touched.set(p.app_number, mergePatch(council, base, p));
    if (!stored.has(p.app_number) && !origin.has(p.app_number)) origin.set(p.app_number, p.origin);
  }
  const changed = [...touched.values()].filter((row) => {
    const s = stored.get(row.app_number);
    return !s || !sameStored(s, row);
  });
  const w = await upsertApps(sql, changed, {
    // A row first seen in a decision or appeal list is not a new application: record what happened to it instead.
    prevForNew: (a): Comparable | null => (origin.get(a.app_number) === 'received' ? null : NOTHING_KNOWN),
  });
  return { ...w, unchanged: w.unchanged + (touched.size - changed.length) };
}

// ───────────────────────── Fetching ─────────────────────────
export type DccRunResult = {
  listed: number; fetched: number; alreadyDone: number; records: number; unreadable: number; ignored: number;
  inserted: number; updated: number; unchanged: number; events: number; newestWeek: string | null;
};

async function get(fetchImpl: typeof fetch, url: string): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetchImpl(url, { headers: { 'User-Agent': SOURCE_UA }, signal: AbortSignal.timeout(30_000) });
      if (r.status === 404) return r;
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
      return r;
    } catch (e) {
      lastErr = e;
      if (attempt < 3) await new Promise((res) => setTimeout(res, attempt * 2000));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Fetches lists not processed before, applies them oldest week first and records each one. */
export async function runDccWeekly(o: { sql: Sql; fetchImpl?: typeof fetch; pageUrl?: string; maxDocs?: number; pauseMs?: number }): Promise<DccRunResult> {
  const fetchImpl = o.fetchImpl ?? fetch;
  const pageUrl = o.pageUrl ?? DCC_LISTS_URL;
  const page = await get(fetchImpl, pageUrl);
  if (!page.ok) throw new Error(`weekly lists page returned HTTP ${page.status}`);
  const links = listDocLinks(await page.text(), pageUrl);
  if (!links.length) throw new Error('no weekly list documents found on the council page (layout changed?)');

  // An IN list, not an array parameter: postgres.js can send an array wrongly as a new pool's first query.
  const done = new Set((await o.sql<{ url: string }[]>`select url from source_documents where url in ${o.sql(links)}`).map((r) => r.url));
  const todo = links.filter((u) => !done.has(u)).slice(0, o.maxDocs ?? 60);
  const res: DccRunResult = { listed: links.length, fetched: 0, alreadyDone: done.size, records: 0, unreadable: 0, ignored: 0, inserted: 0, updated: 0, unchanged: 0, events: 0, newestWeek: null };

  const parsed: { url: string; sha: string; list: DccList }[] = [];
  for (const url of todo) {
    const r = await get(fetchImpl, url);
    if (r.status === 404) continue;
    const buf = Buffer.from(await r.arrayBuffer());
    res.fetched++;
    const xml = readZipEntry(buf, 'word/document.xml');
    if (!xml) throw new Error(`not a Word document: ${url}`);
    parsed.push({ url, sha: crypto.createHash('sha256').update(buf).digest('hex'), list: parseDccList(xml.toString('utf8')) });
    if (o.pauseMs !== 0) await new Promise((done2) => setTimeout(done2, o.pauseMs ?? 400));
  }
  // Oldest week first, so later lists (decisions, appeals) apply on top of earlier ones.
  parsed.sort((a, b) => (a.list.weekEnd ?? '').localeCompare(b.list.weekEnd ?? '') || a.url.localeCompare(b.url));

  if (parsed.length >= 3 && parsed.every((d) => d.list.records.length === 0)) {
    throw new Error(`no records found in ${parsed.length} weekly lists (has the document layout changed?)`);
  }
  for (const { url, sha, list } of parsed) {
    const patches = list.records.map(recordToPatch).filter((p): p is DccPatch => !!p);
    const w = await applyDccPatches(o.sql, patches);
    res.records += list.records.length;
    res.unreadable += list.unreadable;
    res.ignored += list.records.length - patches.length;
    res.inserted += w.inserted; res.updated += w.updated; res.unchanged += w.unchanged; res.events += w.events;
    if (list.weekEnd && (!res.newestWeek || list.weekEnd > res.newestWeek)) res.newestWeek = list.weekEnd;
    await o.sql`
      insert into source_documents (url, source, sha256, week_start, week_end, records, unreadable)
      values (${url}, 'dcc-weekly', ${sha}, ${list.weekStart}, ${list.weekEnd}, ${list.records.length}, ${list.unreadable})
      on conflict (url) do update set sha256 = excluded.sha256, records = excluded.records, unreadable = excluded.unreadable, processed_at = now()`;
  }
  if (parsed.length) await refreshCouncilStats(o.sql);
  return res;
}
