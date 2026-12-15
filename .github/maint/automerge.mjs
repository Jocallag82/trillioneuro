// @ts-check
/**
 * Auto-merge: merges pull requests that need no human judgement, once every
 * check on their exact head commit has passed.
 *
 *   Dependabot   patch and minor updates (majors never), no payment SDKs
 *                (`autoMerge.denyPackages`), only manifest/lockfile/workflow
 *                files, every check run on the head commit green.
 *   Maintenance  PRs from the deterministic tools only (`npm audit fix`,
 *                `eslint --fix`; never Claude), whose evidence covers the
 *                current head commit and passed. A lint fix that touches
 *                sensitive code, or any change to pricing, checkout or billing
 *                code, waits for a person.
 *
 * A PR behind the default branch merges only if the newer commits there
 * changed none of its files; otherwise Dependabot is asked to rebase and the
 * next run merges it.
 * Merging deploys (only the default branch deploys); the deploy guard watches
 * the release and rolls it back if the sites stop answering.
 */
import { appendFileSync } from 'node:fs';
import { loadConfig } from './config.mjs';
import { GitHub } from './github.mjs';
import { globToRegExp } from './guard.mjs';

/** Files a dependency update may touch. */
const DEP_FILES = [/(^|\/)package\.json$/, /(^|\/)package-lock\.json$/, /(^|\/)npm-shrinkwrap\.json$/, /^\.github\/workflows\/[^/]+\.ya?ml$/];

/** Commercial code: pricing, checkout, billing and payments are never merged without a person. */
export const COMMERCIAL = ['**/pricing*', '**/pricing/**', '**/plans*', '**/stripe*', '**/stripe/**', '**/paddle*', '**/payment*', '**/checkout/**', '**/billing/**', '**/subscribe/**', '**/subscription*'];

const OK_CONCLUSIONS = new Set(['success', 'skipped', 'neutral']);

/** "1.2.3" → [1,2,3]; "v4" → [4,0,0]; null when not a version. */
export function semver(/** @type {string} */ v) {
  const m = String(v).trim().replace(/^v/, '').match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  return m ? [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)] : null;
}

/** 'major' | 'minor' | 'patch' | 'unknown' for one version change. */
export function changeType(/** @type {string} */ from, /** @type {string} */ to) {
  const a = semver(from), b = semver(to);
  if (!a || !b) return 'unknown';
  if (b[0] !== a[0]) return 'major';
  if (b[1] !== a[1]) return a[0] === 0 ? 'minor-zero' : 'minor';
  return 'patch';
}

/**
 * Every package a Dependabot PR changes, from its title and body.
 * @returns {{ name: string, from: string, to: string }[]}
 */
export function parseDependabot(/** @type {string} */ title, /** @type {string} */ body) {
  /** @type {Map<string, {name:string,from:string,to:string}>} */ const out = new Map();
  const add = (/** @type {string} */ name, /** @type {string} */ from, /** @type {string} */ to) => { out.set(name.trim(), { name: name.trim(), from: from.trim(), to: to.trim() }); };
  const text = `${title}\n${body ?? ''}`;
  // Group table rows: | [name](url) | `1.0.0` | `1.1.0` |
  for (const m of text.matchAll(/^\|\s*\[?([^\]|\s]+)\]?(?:\([^)]*\))?\s*\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|/gm)) add(m[1], m[2], m[3]);
  // "Updates `name` from 1.0.0 to 1.1.0"
  for (const m of text.matchAll(/Updates `([^`]+)` from ([\w.\-+]+) to ([\w.\-+]+)/g)) add(m[1], m[2], m[3]);
  // "Bumps [name](url) from 1.0.0 to 1.1.0." / "Bump name from 1 to 2"
  for (const m of text.matchAll(/Bumps? \[?([@\w./\-]+)\]?(?:\([^)]*\))? from ([\w.\-+]+) to ([\w.\-+]+?)\.?(?:\s|$)/g)) add(m[1], m[2], m[3]);
  return [...out.values()];
}

function matchGlob(/** @type {string[]} */ globs, /** @type {string} */ name) {
  return globs.some((g) => globToRegExp(g).test(name));
}

/** Whether a check name matches an ignore entry: exact, or a prefix ending in `*`. */
export function ignored(/** @type {string} */ name, /** @type {string[]} */ list) {
  return list.some((e) => (e.endsWith('*') ? e.length > 1 && name.startsWith(e.slice(0, -1)) : name === e));
}

/**
 * Whether the check runs on the head commit allow a merge.
 * @param {{ name: string, status: string, conclusion: string|null }[]} runs
 * @param {{ ignore?: string[], required?: string[] }} o
 */
export function checksVerdict(runs, o = {}) {
  const ignore = o.ignore ?? [];
  const relevant = runs.filter((r) => !ignored(r.name, ignore));
  if (!relevant.length) return { ok: false, why: 'no checks have run on the head commit yet' };
  const pending = relevant.filter((r) => r.status !== 'completed');
  if (pending.length) return { ok: false, why: `checks still running: ${pending.map((r) => r.name).join(', ')}` };
  const bad = relevant.filter((r) => !OK_CONCLUSIONS.has(String(r.conclusion)));
  if (bad.length) return { ok: false, why: `checks not passing: ${bad.map((r) => `${r.name} (${r.conclusion})`).join(', ')}` };
  const missing = (o.required ?? []).filter((n) => !relevant.some((r) => r.name === n));
  if (missing.length) return { ok: false, why: `required checks missing: ${missing.join(', ')}` };
  return { ok: true, why: `${relevant.length} checks passed` };
}

/**
 * Decision for one PR. Pure: everything it needs is passed in.
 * @param {{
 *   pr: { number: number, title: string, body: string|null, draft: boolean, user: { login: string }, head: { ref: string, sha: string, repo: { full_name: string } | null }, base: { ref: string }, labels: { name: string }[] },
 *   repo: string,
 *   defaultBranch: string,
 *   files: string[],
 *   checks: { ok: boolean, why: string },
 *   behind: { by: number, overlap: string[] },
 *   cfg: import('./config.mjs').MaintConfig,
 * }} x
 * @returns {{ merge: boolean, kind: 'dependabot'|'maint'|'other', why: string, rebase?: boolean, undraft?: boolean }}
 */
export function decideMerge(x) {
  const { pr, cfg } = x;
  const am = cfg.autoMerge;
  const labels = new Set(pr.labels.map((l) => l.name));
  /** @type {'dependabot'|'maint'|'other'} */
  const kind = pr.user.login === 'dependabot[bot]' ? 'dependabot' : (pr.user.login === 'github-actions[bot]' && pr.head.ref.startsWith('maint/') && labels.has('maint:pr')) ? 'maint' : 'other';
  const no = (/** @type {string} */ why, extra = {}) => ({ merge: false, kind, why, ...extra });

  if (!am.enabled) return no('autoMerge.enabled is false');
  if (kind === 'other') return no('not a Dependabot or maintenance-tool pull request');
  if (pr.head.repo?.full_name !== x.repo) return no('head branch is in a fork');
  if (pr.base.ref !== x.defaultBranch) return no(`targets ${pr.base.ref}, not ${x.defaultBranch}`);
  if (labels.has('do-not-merge') || labels.has('hold')) return no('labelled to hold');
  const commercial = x.files.filter((f) => matchGlob(COMMERCIAL, f) && !DEP_FILES.some((re) => re.test(f)));
  if (commercial.length) return no(`touches commercial code (${commercial.slice(0, 3).join(', ')}): a person decides`);

  if (kind === 'dependabot') {
    if (!am.dependabot) return no('autoMerge.dependabot is false');
    if (pr.draft) return no('draft');
    const stray = x.files.filter((f) => !DEP_FILES.some((re) => re.test(f)));
    if (stray.length) return no(`changes files beyond manifests and lockfiles: ${stray.slice(0, 3).join(', ')}`);
    const ups = parseDependabot(pr.title, pr.body ?? '');
    if (!ups.length) return no('could not read which packages change');
    const denied = ups.filter((u) => matchGlob(am.denyPackages, u.name));
    if (denied.length) return no(`payment or pinned package (${denied.map((u) => u.name).join(', ')}): a person decides`);
    const kinds = ups.map((u) => ({ ...u, t: changeType(u.from, u.to) }));
    const major = kinds.filter((u) => u.t === 'major' || u.t === 'unknown' || (u.t === 'minor-zero' && !am.allowZeroMinor));
    if (major.length) return no(`major or unreadable version change (${major.slice(0, 3).map((u) => `${u.name} ${u.from}→${u.to}`).join(', ')})`);
  } else {
    const task = (pr.body ?? '').match(/maint:task=(\w+)/)?.[1] ?? '';
    if (!am.maintTasks.includes(task)) return no(`task "${task || '?'}" is not a deterministic tool fix allowed to merge (${am.maintTasks.join(', ')})`);
    if (labels.has('checks-failed')) return no('the pipeline\'s checks failed');
    if (labels.has('architecture-review')) return no('large change: a person reviews');
    if (!(pr.body ?? '').includes(`Test evidence for \`${pr.head.sha.slice(0, 7)}\``)) return no('the evidence does not cover the current head commit');
    if (/❌ fail/.test(pr.body ?? '')) return no('the evidence shows a failure');
    if (labels.has('security-review-required')) {
      const onlyDeps = task === 'audit' && x.files.length > 0 && x.files.every((f) => /(^|\/)package(-lock)?\.json$/.test(f));
      if (!onlyDeps) return no('touches security-sensitive code: a person reviews');
    }
  }

  if (!x.checks.ok) return no(x.checks.why);
  // Behind the default branch: the checks ran without the newer commits. Safe only when those
  // commits changed none of the same files (the build on deploy and the deploy guard cover the rest).
  if (x.behind.by > 0 && x.behind.overlap.length) return no(`behind ${x.defaultBranch} by ${x.behind.by} commit(s) that change the same files (${x.behind.overlap.slice(0, 3).join(', ')})`, { rebase: kind === 'dependabot' });
  if (x.behind.by > 200) return no(`behind ${x.defaultBranch} by ${x.behind.by} commits`, { rebase: kind === 'dependabot' });
  return { merge: true, kind, why: x.checks.why, undraft: pr.draft };
}

async function main() {
  const cfg = loadConfig();
  const gh = new GitHub();
  const dry = process.argv.includes('--dry-run');
  const repoInfo = await gh.call('GET', '//repos/' + gh.repo);
  const defaultBranch = repoInfo.default_branch;
  /** @type {string[]} */ const lines = [];
  const log = (/** @type {string} */ s) => { console.log(s); lines.push(`- ${s}`); };
  const pulls = (await gh.openPulls()).filter((p) => ['dependabot[bot]', 'github-actions[bot]'].includes(p.user?.login));
  let merged = 0;
  for (const lite of pulls) {
    if (merged >= cfg.autoMerge.maxPerRun) { log(`#${lite.number}: merge cap for this run reached (${cfg.autoMerge.maxPerRun})`); continue; }
    const pr = await gh.call('GET', `/pulls/${lite.number}`);
    const files = (await gh.list(`/pulls/${pr.number}/files`, 300)).map((f) => String(f.filename));
    const runs = (await gh.call('GET', `/commits/${pr.head.sha}/check-runs?per_page=100`))?.check_runs ?? [];
    const status = await gh.call('GET', `/commits/${pr.head.sha}/status`);
    const ignore = ['automerge', ...cfg.autoMerge.ignoreChecks];
    let checks = checksVerdict(runs, { ignore });
    const badStatus = (status?.statuses ?? []).filter((/** @type {{ context: string, state: string }} */ s) => !ignored(s.context, ignore) && (s.state === 'failure' || s.state === 'error' || s.state === 'pending'));
    if (checks.ok && badStatus.length) checks = { ok: false, why: `commit status not passing: ${badStatus.map((/** @type {{ context: string, state: string }} */ s) => `${s.context} (${s.state})`).join(', ')}` };
    // Maintenance PRs are opened with the job token, which starts no workflows: their evidence is the check.
    if (lite.user.login === 'github-actions[bot]' && !runs.length) checks = { ok: true, why: 'pipeline evidence passed (no workflow checks on bot-opened PRs)' };
    // Commits on the default branch that the PR does not have, and the files they change.
    const ahead = await gh.call('GET', `/compare/${encodeURIComponent(pr.head.sha)}...${encodeURIComponent(defaultBranch)}`);
    const mainFiles = new Set((ahead?.files ?? []).map((/** @type {any} */ f) => String(f.filename)));
    // The compare API lists at most 300 files: past that, overlap cannot be ruled out.
    const truncated = (ahead?.files ?? []).length >= 300;
    const behind = { by: Number(ahead?.ahead_by ?? 0), overlap: truncated ? ['(too many changes to compare)'] : files.filter((f) => mainFiles.has(f)) };
    const d = decideMerge({ pr, repo: gh.repo, defaultBranch, files, checks, behind, cfg });
    if (!d.merge) {
      log(`#${pr.number} ${pr.title}: wait (${d.why})`);
      if (d.rebase && !dry) {
        const recent = (await gh.list(`/issues/${pr.number}/comments`, 100)).some((c) => /@dependabot rebase/.test(c.body ?? '') && Date.now() - Date.parse(c.created_at) < 24 * 3600_000);
        if (!recent) await gh.comment(pr.number, '@dependabot rebase');
      }
      continue;
    }
    if (dry) { log(`#${pr.number} ${pr.title}: would merge (${d.why})`); continue; }
    if (d.undraft) {
      const token = process.env.GITHUB_TOKEN ?? '';
      const r = await fetch(`${gh.api}/graphql`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'portfolio-maint' }, body: JSON.stringify({ query: 'mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{isDraft}}}', variables: { id: pr.node_id } }) });
      if (!r.ok) { log(`#${pr.number}: could not mark ready (${r.status})`); continue; }
    }
    try {
      await gh.call('PUT', `/pulls/${pr.number}/merge`, { merge_method: 'squash', sha: pr.head.sha, commit_title: `${pr.title} (#${pr.number})`, commit_message: `Merged automatically: ${d.why}.` });
      merged++;
      log(`#${pr.number} ${pr.title}: merged (${d.why})`);
      await gh.call('DELETE', `/git/refs/heads/${pr.head.ref.split('/').map(encodeURIComponent).join('/')}`).catch(() => {});
    } catch (e) {
      log(`#${pr.number}: merge refused (${/** @type {Error} */ (e).message.slice(0, 200)})`);
    }
  }
  if (!pulls.length) log('no Dependabot or maintenance pull requests open');
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Auto-merge\n\n${lines.join('\n')}\n`);
}

if (process.argv[1]?.endsWith('automerge.mjs')) main().catch((e) => { console.error(e); process.exit(1); });
