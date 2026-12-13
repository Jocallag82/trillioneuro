// Dublin City Council weekly lists: parsing (synthetic documents with the real layout), mapping to
// updates, and loading into the test database with fetch stubbed. No network, no real personal data.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb, testSql } from './db';
import { readZipEntry } from '@/lib/docx';
import { DCC_COUNCIL, listDocLinks, mergePatch, parseDccList, recordToPatch, runDccWeekly, type DccPatch, type DccRecord } from '@/lib/dcc-weekly';
import { runIngest, type FetchPage } from '@/lib/ingest';
import { runMatching } from '@/lib/alerts';
import { councilFor, type SourceFeature } from '@/lib/planning';
import { dccDocumentXml, dccDocx, dccPage, zip } from '../fixtures/dcc-list.mjs';

type Fields = [string, string | string[]][];
const APPLICANT = 'Jane Testperson';
const LOCATION = ['12 Example Road, Rathmines,', 'Dublin 6, D06 X1Y2'];
const received = (num: string, date: string, proposal: string, info = ''): Fields => [
  ['Application Number', num], ['Application Type', 'Permission'], ['Registration Date', date], ['Applicant', APPLICANT],
  ['Location', LOCATION], ['Additional Information', info], ['Proposal', proposal]];
const decided = (num: string, decision: string, date: string, type = 'Permission'): Fields => [
  ['Application Number', num], ['Application Type', type], ['Decision', decision], ['Decision Date', date], ['Applicant', APPLICANT],
  ['Location', LOCATION], ['Additional Information', ''], ['Proposal', 'Works to the dwelling']];
const appealNotified = (num: string, appealType: string): Fields => [
  ['Application Number', num], ['Appeal Type', appealType], ['Applicant', APPLICANT], ['Location', LOCATION], ['Additional Information', ''], ['Proposal', 'Works to the dwelling']];
const appealDecided = (num: string, decision: string, date: string): Fields => [
  ['Application Number', num], ['Appeal Decision', decision], ['Appeal Decision Date', date], ['Applicant', APPLICANT], ['Location', LOCATION],
  ['Additional Information', ''], ['Proposal', 'Works to the dwelling']];

const record = (o: Partial<DccRecord>): DccRecord => ({
  section: 'received', area: null, appNumber: 'WEB1/26', appType: 'Permission', location: '1 Test Street, Dublin 1', proposal: 'Works',
  registrationDate: '2026-12-01', decision: null, decisionDate: null, appealType: null, appealDecision: null, appealDecisionDate: null,
  additionalInfo: null, ...o,
});
const patch = (o: Partial<DccRecord>) => recordToPatch(record(o));

describe('parsing a weekly list', () => {
  it('reads every section and drops applicant names', () => {
    const l = parseDccList(dccDocumentXml({ sections: {
      commercial: [received('WEB1001/26', '01/12/2026', 'Change of use from retail unit to café')],
      domestic: [received('WEB1002/26', '02/12/2026', 'Single storey extension to the rear'), received('WEB0900/26', '03/12/2026', 'Revised plans', 'Additional Information Received')],
      decisions: [decided('WEB0800/26', 'GRANT PERMISSION', '04/12/2026')],
      appealsNotified: [],
      appealsDecided: [appealDecided('WEB0500/26', 'GRANT PERMISSION', '05/12/2026')],
    } }));
    expect(l).toMatchObject({ weekStart: '2026-11-30', weekEnd: '2026-12-06', unreadable: 0 });
    expect(l.records.map((r) => [r.section, r.appNumber])).toEqual([
      ['received', 'WEB1001/26'], ['received', 'WEB1002/26'], ['received', 'WEB0900/26'], ['decision', 'WEB0800/26'], ['appeal_decided', 'WEB0500/26'],
    ]);
    expect(l.records[0]).toMatchObject({
      area: 'Area 1 - South East', appType: 'Permission', registrationDate: '2026-12-01',
      location: '12 Example Road, Rathmines, Dublin 6, D06 X1Y2', proposal: 'Change of use from retail unit to café',
    });
    expect(l.records[2].additionalInfo).toBe('Additional Information Received');
    expect(l.records[3]).toMatchObject({ decision: 'GRANT PERMISSION', decisionDate: '2026-12-04' });
    expect(l.records[4]).toMatchObject({ appealDecision: 'GRANT PERMISSION', appealDecisionDate: '2026-12-05' });
    expect(JSON.stringify(l)).not.toContain('Testperson');
  });

  it('handles every heading layout seen in real lists, and empty sections', () => {
    for (const headingStyle of ['joined', 'split', 'bare'] as const) {
      const l = parseDccList(dccDocumentXml({ headingStyle, sections: {
        decisions: [decided('WEB0800/26', 'REFUSE PERMISSION', '04/12/2026')], appealsNotified: [], appealsDecided: [appealDecided('WEB0500/26', 'REFUSE PERMISSION', '05/12/2026')],
      } }));
      expect(l.unreadable, headingStyle).toBe(0);
      expect(l.records.map((r) => r.section), headingStyle).toEqual(['decision', 'appeal_decided']);
    }
  });

  it('trusts a record’s own fields over the heading above it', () => {
    // An amendment printed under "Appeals Decided" that is really a decision.
    const l = parseDccList(dccDocumentXml({ sections: { appealsDecided: [decided('WEB7777/26', 'GRANT PERMISSION', '27/10/2026')] } }));
    expect(l.records.map((r) => r.section)).toEqual(['decision']);
  });

  it('reads the document out of a Word file, deflated or stored', () => {
    const xml = dccDocumentXml({ sections: { domestic: [received('WEB1002/26', '02/12/2026', 'Dormer window')] } });
    for (const deflate of [true, false]) {
      const docx = zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': xml }, { deflate });
      expect(readZipEntry(docx, 'word/document.xml')?.toString('utf8')).toBe(xml);
      expect(readZipEntry(docx, 'word/missing.xml')).toBeNull();
    }
    expect(() => readZipEntry(Buffer.from('plain text, not a zip archive at all'), 'word/document.xml')).toThrow(/not a zip/);
  });

  it('finds list documents on the council page, same site only', () => {
    const page = 'https://www.dublincity.ie/planning/weekly';
    const html = `${dccPage(['/sites/default/files/2026-12/a1-wpl-49-26.docx', '/sites/default/files/2026-12/a1-wpl-49-26.docx', 'a2-wpl-49-26.docx'])}
      <a href="https://elsewhere.example/a3-wpl-49-26.docx">x</a><a href="/files/notice.pdf">pdf</a>`;
    expect(listDocLinks(html, page)).toEqual([
      'https://www.dublincity.ie/sites/default/files/2026-12/a1-wpl-49-26.docx', 'https://www.dublincity.ie/planning/a2-wpl-49-26.docx',
    ]);
  });
});

describe('mapping records to updates', () => {
  it('maps each kind of entry', () => {
    expect(patch({})).toMatchObject({ origin: 'received', app_number: 'WEB1/26', received_date: '2026-12-01', status: 'Registered application', app_type: 'Permission' });
    const fiReply = patch({ additionalInfo: 'Additional Information Received', registrationDate: '2026-12-03' });
    expect(fiReply).toMatchObject({ origin: 'fi_received', fi_received_date: '2026-12-03' });
    expect(fiReply).not.toHaveProperty('received_date');
    expect(fiReply).not.toHaveProperty('status');
    expect(patch({ section: 'decision', decision: 'GRANT PERMISSION', decisionDate: '2026-12-04' }))
      .toMatchObject({ decision: 'Grant permission', decision_date: '2026-12-04', status: 'Decision notice issued' });
    expect(patch({ section: 'decision', decision: 'FURTHER INFORMATION', decisionDate: '2026-12-04' })).toMatchObject({ fi_request_date: '2026-12-04' });
    expect(patch({ section: 'decision', decision: 'APPLICATION WITHDRAWN', decisionDate: '2026-12-04' })).toMatchObject({ withdrawn_date: '2026-12-04' });
    expect(patch({ section: 'appeal_notified', appealType: 'Third Party' })).toMatchObject({ status: 'Decision appealed', appeal_status: 'Appeal lodged (third party)' });
    expect(patch({ section: 'appeal_decided', appealDecision: 'REFUSE PERMISSION', appealDecisionDate: '2026-12-05' }))
      .toMatchObject({ status: 'Appeal decided', appeal_decision: 'Refuse permission', appeal_decision_date: '2026-12-05' });
    expect(patch({ appType: 'Retention Permission' })?.app_type).toBe('Retention');
  });

  it('ignores entries that are not planning applications or not decisions', () => {
    expect(patch({ appType: 'Section 5 Declaration', appNumber: '0099/26' })).toBeNull();
    expect(patch({ proposal: 'EXPP: whether a garden room is exempted development' })).toBeNull();
    expect(patch({ section: 'decision', appType: 'Social Housing Exemption Certificate', decision: 'Grant Social Housing Exemption Cert' })).toBeNull();
    expect(patch({ section: 'decision', decision: 'REQUEST AI EXT OF TIME', decisionDate: '2026-12-04' })).toBeNull();
    expect(patch({ section: 'decision', decision: 'REVISED DRAWINGS ARTICLE 35', decisionDate: '2026-12-04' })).toBeNull();
  });

  it('never moves an application backwards or replaces what is already known', () => {
    const council = councilFor(DCC_COUNCIL);
    const p = (o: Partial<DccRecord>) => patch(o) as DccPatch;
    const fresh = mergePatch(council, null, p({ proposal: 'Rear extension' }));
    const decided = mergePatch(council, { ...fresh, lat: 53.33, lng: -6.26 }, p({ section: 'decision', decision: 'GRANT PERMISSION', decisionDate: '2026-12-04' }));
    const again = mergePatch(council, decided, p({ proposal: 'Something else', registrationDate: '2026-12-09' }));
    expect(again).toMatchObject({ status: 'Decision notice issued', description: 'Rear extension', received_date: '2026-12-01', lat: 53.33, lng: -6.26 });
    const appealDone = mergePatch(council, decided, p({ section: 'appeal_decided', appealDecision: 'GRANT PERMISSION', appealDecisionDate: '2027-03-01' }));
    const lateNotice = mergePatch(council, appealDone, p({ section: 'appeal_notified', appealType: 'Third Party' }));
    expect(lateNotice).toMatchObject({ status: 'Appeal decided', appeal_status: 'Appeal decided', appeal_decision: 'Grant permission' });
    expect(lateNotice.content_hash).toBe(appealDone.content_hash);
  });
});

describe('loading lists into the database', () => {
  const sql = testSql();
  const PAGE = 'https://www.dublincity.ie/planning/weekly';
  const week48 = dccDocx({ weekStart: '23/11/2026', weekEnd: '29/11/2026', sections: {
    domestic: [received('WEB1001/26', '24/11/2026', 'Single storey extension to the rear of the dwelling')],
    decisions: [
      decided('WEB0800/26', 'GRANT PERMISSION', '25/11/2026'),
      decided('WEB0950/26', 'FURTHER INFORMATION', '26/11/2026'),
      decided('0099/26', 'Exempted Development', '26/11/2026', 'Section 5 Declaration'),
      decided('0413/26', 'Grant Social Housing Exemption Cert', '26/11/2026', 'Social Housing Exemption Certificate'),
    ],
  } });
  const week49 = dccDocx({ weekStart: '30/11/2026', weekEnd: '06/12/2026', headingStyle: 'split', sections: {
    domestic: [received('WEB0950/26', '01/12/2026', 'Revised plans', 'Additional Information Received')],
    decisions: [decided('WEB1001/26', 'GRANT PERMISSION', '02/12/2026')],
    appealsNotified: [appealNotified('WEB0800/26', 'Third Party')],
    appealsDecided: [],
  } });
  const docs: Record<string, Buffer> = { '/files/a1-wpl-49-26.docx': week49, '/files/a1-wpl-48-26.docx': week48 };
  const fetched: string[] = [];
  // Newest first, as the council lists them.
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input);
    fetched.push(url);
    if (url === PAGE) return new Response(dccPage(Object.keys(docs)), { headers: { 'content-type': 'text/html' } });
    const doc = docs[new URL(url).pathname];
    return doc ? new Response(new Uint8Array(doc)) : new Response('not found', { status: 404 });
  }) as typeof fetch;

  const national = (num: string, o: Record<string, unknown> = {}): SourceFeature => ({
    attributes: {
      PlanningAuthority: 'Dublin City Council', ApplicationNumber: num, DevelopmentDescription: 'National record: change of use to office',
      DevelopmentAddress: '1 Sample Street, Dublin 2', DevelopmentPostcode: '', ApplicationStatus: 'Registered application', ApplicationType: 'Permission',
      Decision: '', LandUseCode: '', AreaofSite: 0, NumResidentialUnits: 0, OneOffHouse: '', FloorArea: 0, ReceivedDate: Date.parse('2026-07-20'),
      WithdrawnDate: null, DecisionDate: null, DecisionDueDate: null, GrantDate: null, ExpiryDate: null, AppealRefNumber: '', AppealStatus: '',
      AppealDecision: '', AppealDecisionDate: null, FIRequestDate: null, FIRecDate: null, LinkAppDetails: '', ...o,
    },
    geometry: { x: -6.26, y: 53.34 },
  } as unknown as SourceFeature);
  const pages = (features: SourceFeature[]): FetchPage => async (_w, offset) => ({ features: offset ? [] : features, exceeded: false });
  const app = async (num: string) => (await sql`
    select a.description, a.address, a.lat::float8 lat, a.lng::float8 lng, a.status, a.decision, a.decision_date::text, a.received_date::text,
           a.fi_request_date::text, a.fi_received_date::text, a.appeal_status
    from applications a join councils c on c.id = a.council_id where c.slug = 'dublin-city' and a.app_number = ${num}`)[0];
  const events = async (num: string) => (await sql<{ kind: string }[]>`
    select e.kind from application_events e join applications a on a.id = e.application_id where a.app_number = ${num} order by e.id`).map((e) => e.kind);

  beforeAll(async () => {
    await resetDb();
    await runIngest({ sql: sql as never, fetchPage: pages([national('WEB0800/26')]), windowDays: 180, decisionWindowDays: 45 });
  });
  afterAll(() => sql.end());

  it('applies lists oldest first, enriching national rows and adding new ones', async () => {
    const r = await runDccWeekly({ sql: sql as never, fetchImpl, pageUrl: PAGE, pauseMs: 0 });
    expect(r).toMatchObject({ listed: 2, fetched: 2, alreadyDone: 0, records: 8, ignored: 2, unreadable: 0, inserted: 2, updated: 4, events: 5, newestWeek: '2026-12-06' });

    // From the national dataset: location and description kept, the lists add the decision and the appeal.
    expect(await app('WEB0800/26')).toMatchObject({
      description: 'National record: change of use to office', address: '1 Sample Street, Dublin 2', lat: 53.34, lng: -6.26, received_date: '2026-07-20',
      decision: 'Grant permission', decision_date: '2026-11-25', status: 'Decision appealed', appeal_status: 'Appeal lodged (third party)',
    });
    expect(await events('WEB0800/26')).toEqual(['new', 'decision', 'appeal']);
    // New in the lists: received, then decided a week later.
    expect(await app('WEB1001/26')).toMatchObject({
      description: 'Single storey extension to the rear of the dwelling', address: '12 Example Road, Rathmines, Dublin 6, D06 X1Y2', lat: null,
      received_date: '2026-11-24', decision: 'Grant permission', status: 'Decision notice issued',
    });
    expect(await events('WEB1001/26')).toEqual(['new', 'decision']);
    // First seen through a further-information request: not announced as a new application.
    expect(await app('WEB0950/26')).toMatchObject({ received_date: null, fi_request_date: '2026-11-26', fi_received_date: '2026-12-01' });
    expect(await events('WEB0950/26')).toEqual(['further_info']);
    // Section 5 declarations and exemption certificates are not stored; applicant names never are.
    const [{ n }] = await sql`select count(*)::int n from applications where app_number in ('0099/26', '0413/26')`;
    expect(n).toBe(0);
    const [{ leaks }] = await sql`
      select (select count(*) from applications where description ilike '%Testperson%' or address ilike '%Testperson%')
           + (select count(*) from application_events where new_value ilike '%Testperson%') leaks`;
    expect(Number(leaks)).toBe(0);
    expect(await sql`select week_start::text, week_end::text, records from source_documents order by week_end`).toEqual([
      { week_start: '2026-11-23', week_end: '2026-11-29', records: 5 }, { week_start: '2026-11-30', week_end: '2026-12-06', records: 3 },
    ]);
  });

  it('does not fetch or write a list twice', async () => {
    fetched.length = 0;
    const r = await runDccWeekly({ sql: sql as never, fetchImpl, pageUrl: PAGE, pauseMs: 0 });
    expect(r).toMatchObject({ listed: 2, fetched: 0, alreadyDone: 2, inserted: 0, updated: 0, events: 0 });
    expect(fetched).toEqual([PAGE]);
  });

  it('stops with an error when lists no longer parse (layout change)', async () => {
    const blank = dccDocx({ sections: {} });
    const empty: Record<string, Buffer> = { '/x/a1.docx': blank, '/x/a2.docx': blank, '/x/a3.docx': blank };
    const f = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url === PAGE) return new Response(dccPage(Object.keys(empty)));
      return new Response(new Uint8Array(empty[new URL(url).pathname]));
    }) as typeof fetch;
    await expect(runDccWeekly({ sql: sql as never, fetchImpl: f, pageUrl: PAGE, pauseMs: 0 })).rejects.toThrow(/layout/);
    const [{ n }] = await sql`select count(*)::int n from source_documents where url like '%/x/%'`;
    expect(n).toBe(0);
  });

  it('the national dataset no longer overwrites Dublin City rows, but still adds new ones', async () => {
    const stale = national('WEB0800/26', { ApplicationStatus: 'Registered application', DevelopmentDescription: 'Stale national copy' });
    const r = await runIngest({
      sql: sql as never, fetchPage: pages([stale, national('WEB0100/26')]), windowDays: 180, decisionWindowDays: 45, insertOnlyCouncils: new Set([DCC_COUNCIL]),
    });
    expect(r).toMatchObject({ inserted: 1, updated: 0 });
    expect(await app('WEB0800/26')).toMatchObject({ description: 'National record: change of use to office', status: 'Decision appealed' });
  });

  it('alerts announce applications received, not ones first seen through a decision', async () => {
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, password_hash, display_name, email_verified_at) values ('dcc@example.com', 'x', 'dcc', now()) returning id::text`;
    const [c] = await sql<{ id: number }[]>`select id from councils where slug = 'dublin-city'`;
    const [a] = await sql<{ id: string }[]>`
      insert into alerts (user_id, name, council_ids, matched_through, created_at)
      values (${u.id}, 'Dublin City', ${sql.array([c.id])}::smallint[], '2026-12-01T00:00:00Z', '2026-11-01T00:00:00Z') returning id::text`;
    await sql`update applications set first_seen_at = '2026-12-07T10:00:00Z'`;
    await runMatching(sql as never, new Date('2026-12-08T05:40:00Z'));
    const matched = await sql<{ app_number: string }[]>`
      select ap.app_number from alert_matches m join applications ap on ap.id = m.application_id where m.alert_id = ${a.id} order by 1`;
    expect(matched.map((m) => m.app_number)).toEqual(['WEB1001/26']);
  });
});
