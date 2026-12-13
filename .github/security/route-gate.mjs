#!/usr/bin/env node
// Fails when an API route or server action gains a risky flag that is not in
// the committed baseline. Existing flags are accepted debt, tracked in the
// security register; new ones need a fix or a reviewed baseline update.
//
//   node route-gate.mjs <repoDir> <baseline.json>            check
//   node route-gate.mjs <repoDir> <baseline.json> --update   accept current state
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const GATED = new Set([
  'privileged-write-no-identity', 'privileged-read-no-identity', 'cron-without-cron-auth',
  'webhook-without-signature', 'raw-sql', 'postgrest-filter-interpolation', 'fetch-user-url(ssrf-review)',
]);

const [repo, baselinePath] = process.argv.slice(2);
const update = process.argv.includes('--update');
if (!repo || !baselinePath) { console.error('usage: route-gate.mjs <repoDir> <baseline.json> [--update]'); process.exit(2); }

const out = join(mkdtempSync(join(tmpdir(), 'routes-')), 'routes.json');
execFileSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'route-inventory.mjs'), repo, '--json', out], { stdio: ['ignore', 'ignore', 'inherit'] });
const entries = JSON.parse(readFileSync(out, 'utf8'));

const current = [...new Set(entries.flatMap((e) => e.flags.filter((f) => GATED.has(f)).map((f) => `${e.file} :: ${f}`)))].sort();

if (update || !existsSync(baselinePath)) {
  writeFileSync(baselinePath, JSON.stringify({ note: 'Accepted route flags. Review every addition.', flags: current }, null, 1) + '\n');
  console.log(`baseline written: ${current.length} accepted flags`);
  process.exit(0);
}

const accepted = new Set(JSON.parse(readFileSync(baselinePath, 'utf8')).flags);
const added = current.filter((k) => !accepted.has(k));
const fixed = [...accepted].filter((k) => !current.includes(k));

for (const k of added) {
  const [file, flag] = k.split(' :: ');
  console.log(`::error file=${file}::New security flag "${flag}". Add auth/validation, or update the baseline after review.`);
}
console.log(`route gate: ${current.length} flags, ${added.length} new, ${fixed.length} resolved since baseline`);
if (fixed.length) console.log(`resolved (run with --update to shrink the baseline):\n  ${fixed.join('\n  ')}`);
process.exit(added.length ? 1 : 0);
