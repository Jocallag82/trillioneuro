// Minimal stand-in for the ArcGIS FeatureServer query endpoint, serving the recorded fixture page.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2] || 3401);
const dir = path.dirname(fileURLToPath(import.meta.url));
const features = JSON.parse(fs.readFileSync(path.join(dir, '../fixtures/source-page.json'), 'utf8')).features;

http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname === '/health') return res.end('ok');
  if (url.pathname !== '/FeatureServer/0/query') { res.statusCode = 404; return res.end(); }
  const offset = Number(url.searchParams.get('resultOffset') || 0);
  const size = Number(url.searchParams.get('resultRecordCount') || 2000);
  const page = features.slice(offset, offset + size);
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ features: page, exceededTransferLimit: offset + size < features.length }));
}).listen(port, () => console.log(`mock source on ${port}`));
