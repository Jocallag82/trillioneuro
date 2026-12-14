#!/usr/bin/env node
// @ts-check
/**
 * Daily triage, run by .github/workflows/maint-triage.yml.
 *
 *   1. Runs the repository checks (checks.mjs) and, when configured, pulls the
 *      site-level findings for this repository from Portfolio Intelligence.
 *   2. Applies the policy (policy.mjs) to each finding.
 *   3. Keeps one GitHub issue per finding: opens new ones (capped per run),
 *      refreshes changed ones, reopens regressions, closes resolved ones.
 *   4. Starts fixes within the caps: tool fixes and Claude proposals for
 *      issues the policy allows, never for `approval` issues until a
 *      maintainer adds `maint:approved`, never for `track` or `forbidden`.
 *   5. Updates the pinned "Maintenance report" issue, which the dashboard reads.
 *
 * Usage: node .github/maint/triage.mjs [--full] [--dry-run]
 */
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { loadConfig } from './config.mjs';
import { decide, atLeast, KIT_VERSION, SEVERITIES } from './policy.mjs';
import { GitHub, LABELS } from './github.mjs';
import * as checks from './checks.mjs';

/**
 * @typedef {{ fp: string, source: 'local'|'platform', rule: string, category: string, severity: string, title: string, detail?: string, evidence?: Record<string, unknown>, link?: string, sites?: string[] }} Item
 */

export function localFingerprint(/** @type {string} */ repo, /** @type {import('./checks.mjs').LocalFinding} */ f) {
  return 'l' + createHash('sha256').update([repo.toLowerCase(), f.rule, f.key ?? ''].join('|')).digest('hex').slice(0, 24);
}

/** Reads the hidden marker of an issue body. */
export function parseMarker(/** @type {string|null|undefined} */ body) {
  const m = String(body ?? '').match(/<!-- maint:fp=([a-z0-9]+) src=(local|platform) rule=([^\s]+) hash=([a-f0-9]+) -->/);
  return m ? { fp: m[1], source: /** @type {'local'|'platform'} */ (m[2]), rule: m[3], hash: m[4] } : null;
}

export function issueBody(/** @type {Item} */ it, /** @type {ReturnType<typeof decide>} */ d) {
  const content = [
    `**Severity:** ${it.severity} · **Category:** ${it.category.replace('_', ' ')} · **Rule:** \`${it.rule}\``,
    it.sites?.length ? `**Sites:** ${it.sites.slice(0, 20).join(', ')}` : '',
    '',
    it.detail ?? '',
    '',
    '### What happens next',
    ({
      auto: 'A tool prepares the fix on a branch (`npm audit fix` or `eslint --fix`) and opens a pull request with test, type-check and build results. A person reviews and merges.',
      ai: 'Claude Code analyses the cause, makes the change on a branch, runs the tests, type check and production build, and opens a pull request with the evidence. A person reviews and merges.',
      approval: 'This needs approval first. To let Claude Code prepare a fix, a maintainer adds the label **`maint:approved`**. The pull request still needs review before merge.',
      track: 'No code automation applies. This issue is for a person.',
      forbidden: 'Automation never changes this (DNS, domains, certificates, billing, hosting settings or databases). A person fixes it in the provider\'s console.',
    })[d.action],
    `\n_Why:_ ${d.why}`,
    it.link ? `\n[Open in Portfolio Intelligence](${it.link})` : '',
    it.evidence && Object.keys(it.evidence).length ? `\n<details><summary>Evidence</summary>\n\n\`\`\`json\n${JSON.stringify(it.evidence, null, 2).slice(0, 6000)}\n\`\`\`\n</details>` : '',
  ].join('\n');
  const hash = createHash('sha256').update(it.title + content).digest('hex').slice(0, 12);
  return `${content}\n\n<!-- maint:fp=${it.fp} src=${it.source} rule=${it.rule} hash=${hash} -->`;
}

/** Order for opening issues and starting fixes: severity, then policy, then title. */
export function priority(/** @type {Item} */ a, /** @type {Item} */ b) {
  const sa = SEVERITIES.indexOf(/** @type {any} */ (a.severity)), sb = SEVERITIES.indexOf(/** @type {any} */ (b.severity));
  return sa - sb || a.title.localeCompare(b.title);
}

/** Pull this repository's open findings from Portfolio Intelligence. null = not configured or unreachable. */
export async function fetchQueue(/** @type {string} */ repo, /** @type {(m:string)=>void} */ log) {
  const url = process.env.MAINT_API_URL, token = process.env.MAINT_API_TOKEN;
  if (!url || !token) { log('Portfolio Intelligence queue: not configured (MAINT_API_URL / MAINT_API_TOKEN)'); return null; }
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/api/maintenance/queue?repo=${encodeURIComponent(repo)}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) { log(`Portfolio Intelligence queue: HTTP ${r.status}`); return null; }
    const j = await r.json();
    return /** @type {Item[]} */ ((j.items ?? []).map((/** @type {any} */ x) => ({
      fp: 'p' + String(x.fingerprint).slice(0, 24), source: 'platform', rule: String(x.rule), category: String(x.category), severity: String(x.severity),
      title: String(x.title).slice(0, 240), detail: String(x.detail ?? ''), evidence: x.evidence ?? {}, link: x.link, sites: x.sites,
    })));
  } catch (e) {
    log(`Portfolio Intelligence queue unreachable: ${/** @type {Error} */ (e).message}`);
    return null;
  }
}


/**
 * @typedef {{ number: number, item: Item, d: ReturnType<typeof decide>, labels: string[] }} OpenIssue
 * @typedef {{ dry?: boolean, log?: (m: string) => void, now?: Date }} RunOpts
 */

/**
 * Makes the maintenance issues match the findings: one issue per finding.
 * New ones open (at most issues.maxNewPerRun per run, most severe first),
 * changed ones refresh, regressions reopen (unless a person closed the issue
 * as "not planned"), and resolved ones close, but only when the check that
 * owns them ran this time.
 * @param {Pick<GitHub, 'maintIssues'|'createIssue'|'updateIssue'|'comment'|'addLabels'>} gh
 * @param {import('./config.mjs').MaintConfig} cfg
 * @param {Item[]} wanted  findings at or above the severity floor, sorted by priority
 * @param {Set<string>} owned  rules whose local check ran
 * @param {boolean} queueFetched  whether Portfolio Intelligence answered
 * @param {RunOpts} [o]
 */
export async function syncIssues(gh, cfg, wanted, owned, queueFetched, o = {}) {
  const log = o.log ?? (() => {});
  const today = (o.now ?? new Date()).toISOString().slice(0, 10);
  const existing = await gh.maintIssues();
  const byFp = new Map();
  for (const i of existing) { const m = parseMarker(i.body); if (m && !byFp.has(m.fp)) byFp.set(m.fp, { issue: i, marker: m }); }
  let opened = 0, updated = 0, reopened = 0, closed = 0;
  const current = new Set(wanted.map((w) => w.fp));
  /** @type {OpenIssue[]} */ const open = [];

  for (const it of wanted) {
    const d = decide(it);
    const body = issueBody(it, d);
    const hash = parseMarker(body)?.hash;
    const title = `[maint] ${it.title}`.slice(0, 250);
    const prev = byFp.get(it.fp);
    if (!prev) {
      if (opened >= cfg.issues.maxNewPerRun) continue;
      opened++;
      log(`open: ${title} (${d.action})`);
      if (!o.dry) { const created = await gh.createIssue({ title, body, labels: d.labels }); open.push({ number: created.number, item: it, d, labels: d.labels }); }
      continue;
    }
    const issue = prev.issue;
    const labels = issue.labels.map((/** @type {any} */ l) => (typeof l === 'string' ? l : l.name));
    if (issue.state === 'closed') {
      if (issue.state_reason === 'not_planned') continue; // a person decided not to fix it: respect that
      reopened++;
      log(`reopen #${issue.number}: detected again`);
      if (!o.dry) { await gh.updateIssue(issue.number, { state: 'open', title, body }); await gh.comment(issue.number, `Detected again on ${today}. Reopening.`); }
    } else if (prev.marker.hash !== hash) {
      updated++;
      if (!o.dry) await gh.updateIssue(issue.number, { title, body });
    }
    const missing = d.labels.filter((l) => !labels.includes(l));
    if (missing.length && !o.dry) await gh.addLabels(issue.number, missing);
    open.push({ number: issue.number, item: it, d, labels: [...labels, ...missing] });
  }

  for (const { issue, marker } of byFp.values()) {
    if (issue.state !== 'open' || current.has(marker.fp)) continue;
    const covered = marker.source === 'local' ? owned.has(marker.rule) : queueFetched;
    if (!covered) continue;
    closed++;
    log(`close #${issue.number}: no longer detected`);
    if (!o.dry) { await gh.comment(issue.number, `No longer detected on ${today}. Closing; it reopens if it comes back.`); await gh.updateIssue(issue.number, { state: 'closed', state_reason: 'completed' }); }
  }
  return { opened, updated, reopened, closed, open };
}

/**
 * Starts fixes within two caps: open maintenance PRs (reviewer attention) and
 * fix runs per week (Actions minutes and Claude spend). Most severe first.
 * @param {Pick<GitHub, 'openPulls'|'runsSince'|'addLabels'|'dispatch'>} gh
 * @param {import('./config.mjs').MaintConfig} cfg
 * @param {OpenIssue[]} open
 * @param {string} branch
 * @param {RunOpts} [o]
 */
export async function startFixes(gh, cfg, open, branch, o = {}) {
  const log = o.log ?? (() => {});
  const now = o.now ?? new Date();
  const pulls = await gh.openPulls();
  const maintPrs = pulls.filter((p) => p.labels.some((/** @type {any} */ l) => l.name === 'maint:pr'));
  const prForIssue = new Set(maintPrs.map((p) => Number(String(p.body ?? '').match(/maint:issue=(\d+)/)?.[1])).filter(Boolean));
  let runs = 0;
  try { runs = (await gh.runsSince('maint-fix.yml', new Date(now.getTime() - 7 * 86_400_000).toISOString())).length; } catch { /* workflow not on the default branch yet */ }
  let budget = Math.max(0, Math.min(cfg.ai.maxOpenPrs - maintPrs.length, cfg.ai.maxRunsPerWeek - runs));
  log(`fix budget: ${budget} (open maintenance PRs ${maintPrs.length}/${cfg.ai.maxOpenPrs}, runs this week ${runs}/${cfg.ai.maxRunsPerWeek})`);
  /** @type {string[]} */ const started = [];
  const tasksStarted = new Set();
  for (const it of [...open].sort((a, b) => priority(a.item, b.item))) {
    if (budget <= 0) break;
    if (prForIssue.has(it.number) || it.labels.includes('maint:no-fix') || it.labels.includes('maint:in-progress')) continue;
    const task = it.d.action === 'auto' ? (it.item.rule.startsWith('dep.vulnerable') ? 'audit' : 'lint') : 'issue';
    const go = it.d.action === 'auto' ? (task === 'audit' ? cfg.auditFix.enabled : cfg.lintFix.enabled)
      : it.d.action === 'ai' ? cfg.ai.enabled
      : it.d.action === 'approval' ? cfg.ai.enabled && it.labels.includes('maint:approved')
      : false;
    if (!go || (task !== 'issue' && tasksStarted.has(task))) continue;
    budget--;
    tasksStarted.add(task);
    started.push(`#${it.number} (${task})`);
    if (!o.dry) { await gh.addLabels(it.number, ['maint:in-progress']); await gh.dispatch('maint-fix.yml', branch, { task, issue: String(it.number) }); }
  }
  // Housekeeping: weekly lint pass (Mondays), monthly docs (1st) and test-coverage (15th) passes.
  const hasTaskPr = (/** @type {string} */ t) => tasksStarted.has(t) || maintPrs.some((p) => String(p.body ?? '').includes(`maint:task=${t}`));
  /** @type {string[]} */ const scheduled = [];
  if (cfg.lintFix.enabled && now.getUTCDay() === 1 && !hasTaskPr('lint')) scheduled.push('lint');
  if (cfg.ai.enabled && cfg.ai.tasks.docs && now.getUTCDate() === 1 && !hasTaskPr('docs')) scheduled.push('docs');
  if (cfg.ai.enabled && cfg.ai.tasks.tests && now.getUTCDate() === 15 && !hasTaskPr('tests')) scheduled.push('tests');
  for (const t of scheduled) {
    if (budget <= 0) break;
    budget--;
    started.push(t);
    if (!o.dry) await gh.dispatch('maint-fix.yml', branch, { task: t, issue: '' });
  }
  log(`started: ${started.join(', ') || 'none'}`);
  return started;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dry = args.has('--dry-run');
  const full = args.has('--full') || new Date().getUTCDay() === 1;
  const lines = /** @type {string[]} */ ([]);
  const log = (/** @type {string} */ m) => { lines.push(m); console.log(m); };
  const cfg = loadConfig();
  const gh = new GitHub();
  const repo = gh.repo;
  const repoInfo = await gh.call('GET', '//repos/' + repo);
  const branch = repoInfo.default_branch;

  // 1. Checks.
  const results = [await checks.ciStatus(cfg, gh, branch), await checks.audit(cfg), await checks.frameworks(cfg)];
  if (full) results.push(await checks.typecheck(cfg), await checks.lint(cfg));
  for (const r of results) log(`check ${r.name}: ${r.ran ? `${r.findings.length} finding(s)` : `did not run (${r.note})`}`);
  const owned = new Set(results.filter((r) => r.ran).flatMap((r) => r.owns));
  /** @type {Item[]} */
  const items = results.flatMap((r) => r.findings.map((f) => ({ fp: localFingerprint(repo, f), source: /** @type {const} */ ('local'), ...f })));
  const queue = await fetchQueue(repo, log);
  if (queue) items.push(...queue.filter((q) => !q.rule.startsWith('dep.')));
  const wanted = items.filter((i) => atLeast(i.severity, cfg.issues.minSeverity)).sort(priority);
  log(`${items.length} finding(s), ${wanted.length} at or above ${cfg.issues.minSeverity}`);

  // 2–4. Issues and fixes.
  if (!dry) await gh.ensureLabels(LABELS);
  const { opened, updated, reopened, closed, open } = await syncIssues(gh, cfg, wanted, owned, queue !== null, { dry, log });
  const started = await startFixes(gh, cfg, open, branch, { dry, log });

  // 5. Report issue (machine-readable block for the dashboard).
  const stats = {
    kit: KIT_VERSION, at: new Date().toISOString(), full, checks: Object.fromEntries(results.map((r) => [r.name, { ran: r.ran, findings: r.findings.length, note: r.note ?? null, stats: r.stats ?? null }])),
    platform: queue === null ? null : queue.length, findings: items.length, issues: { opened, updated, reopened, closed, open: open.length }, started,
    byAction: open.reduce((/** @type {Record<string,number>} */ a, o) => ({ ...a, [o.d.action]: (a[o.d.action] ?? 0) + 1 }), {}),
  };
  const report = [
    `Updated ${stats.at.slice(0, 16).replace('T', ' ')} UTC by the daily triage (kit ${KIT_VERSION}).`,
    '',
    '| Check | Result |', '|---|---|',
    ...results.map((r) => `| ${r.name} | ${r.ran ? `${r.findings.length} finding(s)` : `not run: ${r.note}`} |`),
    `| Portfolio Intelligence | ${queue === null ? 'not connected' : `${queue.length} finding(s)`} |`,
    '',
    `Issues: ${opened} opened, ${updated} updated, ${reopened} reopened, ${closed} closed. Fixes started: ${started.join(', ') || 'none'}.`,
    '',
    '```text', ...lines.slice(-40), '```',
    '',
    `<!-- maint:report ${JSON.stringify(stats)} -->`,
  ].join('\n');
  if (!dry) {
    const reports = (await gh.list('/issues?labels=maint%3Areport&state=open', 10)).filter((i) => !i.pull_request);
    if (reports[0]) await gh.updateIssue(reports[0].number, { body: report });
    else {
      await gh.createIssue({ title: 'Maintenance report', body: report, labels: ['maint:report'] });
    }
  }
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.replace(/<!--[\s\S]*?-->/g, '') + '\n');
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('triage.mjs')) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
