// Minimal stand-in for the ArcGIS FeatureServer query endpoint, serving the recorded fixture page.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dccDocx, dccPage } from '../fixtures/dcc-list.mjs';

const port = Number(process.argv[2] || 3401);
const dir = path.dirname(fileURLToPath(import.meta.url));
const features = JSON.parse(fs.readFileSync(path.join(dir, '../fixtures/source-page.json'), 'utf8')).features;

// Dublin City weekly lists: one synthetic list for the week that ended two days ago.
const DAY = 86_400_000;
const dmy = (t) => new Date(t).toISOString().slice(0, 10).split('-').reverse().join('/');
const weekEnd = Date.now() - 2 * DAY, weekStart = weekEnd - 6 * DAY;
export const DCC_DOC = '/dcc/files/a1-wpl-test.docx';
const dccList = dccDocx({ weekStart: dmy(weekStart), weekEnd: dmy(weekEnd), sections: {
  domestic: [[['Application Number', 'WEB9001/26'], ['Application Type', 'Permission'], ['Registration Date', dmy(weekStart)], ['Applicant', 'Test Applicant'],
    ['Location', ['3 Sample Terrace, Ranelagh,', 'Dublin 6']], ['Additional Information', ''], ['Proposal', 'Single storey extension to the rear and a new rooflight']]],
  decisions: [[['Application Number', 'WEB8001/26'], ['Application Type', 'Permission'], ['Decision', 'GRANT PERMISSION'], ['Decision Date', dmy(weekEnd)],
    ['Applicant', 'Test Applicant'], ['Location', '9 Example Lane, Dublin 8'], ['Additional Information', ''], ['Proposal', 'Change of use from office to two apartments']]],
} });

http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname === '/health') return res.end('ok');
  if (url.pathname === '/dcc/weekly') { res.setHeader('Content-Type', 'text/html'); return res.end(dccPage([DCC_DOC])); }
  if (url.pathname === DCC_DOC) { res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); return res.end(dccList); }
  if (url.pathname !== '/FeatureServer/0/query') { res.statusCode = 404; return res.end(); }
  const offset = Number(url.searchParams.get('resultOffset') || 0);
  const size = Number(url.searchParams.get('resultRecordCount') || 2000);
  const page = features.slice(offset, offset + size);
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ features: page, exceededTransferLimit: offset + size < features.length }));
}).listen(port, () => console.log(`mock source on ${port}`));
