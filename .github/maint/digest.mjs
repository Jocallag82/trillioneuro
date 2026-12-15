// @ts-check
/**
 * Weekly digest: one new issue a week, so GitHub emails the owner a summary
 * of what the automation did and anything it could not fix by itself. No
 * email service or key: GitHub notifies watchers of new issues. The previous
 * digest is closed, so there is only ever one open.
 */
import { appendFileSync } from 'node:fs';
import { GitHub } from './github.mjs';

const FAILED = new Set(['failure', 'timed_out', 'startup_failure']);

/**
 * @param {{
 *   since: string,
 *   runs: { name: string, conclusion: string|null, event: string, html_url: string }[],
 *   merged: { number: number, title: string, user: string }[],
 *   waiting: { number: number, title: string, user: string }[],
 *   issues: { number: number, title: string, labels: string[] }[],
 *   reportUrl?: string,
 * }} d
 * @returns {{ title: string, body: string, problems: number }}
 */
export function renderDigest(d) {
  /** @type {Map<string, { total: number, failed: number, last: string }>} */ const byWf = new Map();
  for (const r of d.runs) {
    if (r.conclusion === null || r.conclusion === 'cancelled' || r.conclusion === 'skipped') continue;
    const w = byWf.get(r.name) ?? { total: 0, failed: 0, last: r.html_url };
    w.total++; if (FAILED.has(r.conclusion)) { w.failed++; w.last = r.html_url; }
    byWf.set(r.name, w);
  }
  const failing = [...byWf].filter(([, w]) => w.failed > 0).sort((a, b) => b[1].failed - a[1].failed);
  const urgent = d.issues.filter((i) => i.labels.some((l) => ['maint:deploy-guard', 'needs-attention', 'sev:critical', 'sev:high'].includes(l)));
  const problems = failing.filter(([, w]) => w.failed === w.total).length + urgent.length;
  const date = d.since.slice(0, 10);
  const title = problems ? `Weekly status from ${date}: ${problems} item(s) the automation could not clear` : `Weekly status from ${date}: all healthy`;
  const totalRuns = [...byWf.values()].reduce((n, w) => n + w.total, 0);
  const body = [
    problems ? 'The automation keeps retrying everything below. Nothing here needs you unless it repeats next week.' : 'Everything ran. Nothing needs you.',
    '',
    `### Jobs (${totalRuns} runs, ${byWf.size} workflows)`,
    failing.length ? failing.map(([n, w]) => `- ${w.failed === w.total ? '🔴' : '🟡'} **${n}**: ${w.failed} of ${w.total} runs failed ([latest failure](${w.last}))`).join('\n') : '- ✅ every workflow succeeded',
    '',
    `### Merged automatically (${d.merged.length})`,
    d.merged.length ? d.merged.map((p) => `- #${p.number} ${p.title}`).join('\n') : '- none',
    '',
    `### Open incidents and high-severity findings (${urgent.length})`,
    urgent.length ? urgent.map((i) => `- #${i.number} ${i.title}`).join('\n') : '- none',
    '',
    `### Waiting for a person by policy (${d.waiting.length})`,
    'Major upgrades, payment SDKs and commercial code never merge automatically.',
    d.waiting.length ? d.waiting.map((p) => `- #${p.number} ${p.title}`).join('\n') : '- none',
    ...(d.reportUrl ? ['', `Full daily report: ${d.reportUrl}`] : []),
    '',
    '<!-- maint:digest -->',
  ].join('\n');
  return { title, body, problems };
}

async function main() {
  const gh = new GitHub();
  const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
  const runs = (await gh.list(`/actions/runs?created=${encodeURIComponent('>=' + since)}`, 2000)).map((r) => ({ name: String(r.name), conclusion: r.conclusion, event: r.event, html_url: r.html_url }));
  const closed = await gh.list('/pulls?state=closed&sort=updated&direction=desc', 200);
  const bots = ['dependabot[bot]', 'github-actions[bot]'];
  const merged = closed.filter((p) => p.merged_at && p.merged_at >= since && bots.includes(p.user?.login)).map((p) => ({ number: p.number, title: p.title, user: p.user.login }));
  const waiting = (await gh.openPulls()).filter((p) => bots.includes(p.user?.login)).map((p) => ({ number: p.number, title: p.title, user: p.user.login }));
  const issues = (await gh.list('/issues?state=open', 500)).filter((i) => !i.pull_request).map((i) => ({ number: i.number, title: i.title, labels: (i.labels ?? []).map((/** @type {any} */ l) => l.name) }));
  const report = issues.find((i) => i.labels.includes('maint:report'));
  const reportUrl = report ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${gh.repo}/issues/${report.number}` : undefined;
  const d = renderDigest({ since, runs, merged, waiting, issues, reportUrl });
  await gh.ensureLabels([{ name: 'maint:digest', color: 'ededed', description: 'Weekly status digest' }]);
  for (const old of issues.filter((i) => i.labels.includes('maint:digest'))) await gh.updateIssue(old.number, { state: 'closed', state_reason: 'completed' });
  const created = await gh.createIssue({ title: d.title, body: d.body, labels: ['maint:digest'] });
  console.log(`opened ${created.html_url}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${d.title}\n\n${d.body}\n`);
}

if (process.argv[1]?.endsWith('digest.mjs')) main().catch((e) => { console.error(e); process.exit(1); });
