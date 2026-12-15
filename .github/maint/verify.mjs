#!/usr/bin/env node
// @ts-check
/**
 * Third job of maint-fix.yml. Applies the proposed patch to a fresh checkout
 * of the default branch, runs the change guard, commits on a new branch, runs
 * the type check, lint, tests and production build, pushes the branch and
 * opens a pull request with the evidence. It never merges, and the branch
 * never deploys (only the default branch deploys).
 *
 * A PR opens as a draft when a check failed or the change is security-
 * sensitive or large; a person decides either way.
 */
import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, run, secretValues } from './config.mjs';
import { checkChanges, parseNumstat } from './guard.mjs';
import { allPassed, renderEvidence, runChecks } from './evidence.mjs';
import { GitHub } from './github.mjs';

const read = (/** @type {string} */ f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');

/** PR body: Claude's (or the tool's) explanation, the guard result, the evidence, then the markers. */
export function prBody(/** @type {{ spec: any, summary: string, guard: ReturnType<typeof checkChanges>, evidence: string, meta: any, passed: boolean, runUrl?: string }} */ p) {
  const { spec, guard, meta } = p;
  const who = spec.task === 'audit' || spec.task === 'lint' ? 'a deterministic tool (no AI)' : 'Claude Code';
  return [
    spec.issue ? `${p.passed && !guard.sensitive.length && !guard.architectural ? 'Closes' : 'Refs'} #${spec.issue}` : `Scheduled ${spec.task} task.`,
    '',
    `Prepared by ${who} in the maintenance pipeline${p.runUrl ? ` ([run](${p.runUrl}))` : ''}. ${['audit', 'lint'].includes(spec.task) ? '**Merges by itself** once every check has passed (deterministic tool fix); add the label `hold` to stop it.' : '**Review before merging: Claude\'s changes never merge by themselves.**'}`,
    '',
    p.summary.trim() || '_No summary was written._',
    '',
    '### Change guard',
    `${guard.files} file(s), ${guard.lines} line(s) changed.`,
    guard.reasons.length ? guard.reasons.map((r) => `- ${r}`).join('\n') : '- Nothing sensitive or out of scope.',
    '',
    p.evidence,
    '',
    meta.costUsd != null ? `<sub>Claude Code: ${meta.turns ?? '?'} turns, $${Number(meta.costUsd).toFixed(2)}.</sub>` : '',
    '',
    `<!-- maint:issue=${spec.issue ?? ''} maint:task=${spec.task} -->`,
  ].join('\n');
}

async function main() {
  const cfg = loadConfig();
  const gh = new GitHub();
  const spec = JSON.parse(read('.maint/task.json'));
  const meta = JSON.parse(read('.maint/meta.json') || '{}');
  const runUrl = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  const base = (await gh.call('GET', '//repos/' + gh.repo)).default_branch;
  const issue = Number(spec.issue || 0);
  const finish = async () => { if (issue) await gh.call('DELETE', `/issues/${issue}/labels/${encodeURIComponent('maint:in-progress')}`).catch(() => {}); };
  const noFix = async (/** @type {string} */ why) => {
    console.log(`No PR: ${why}`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `No pull request: ${why}\n`);
    if (issue) {
      await gh.comment(issue, `The maintenance pipeline did not open a pull request.\n\n${why}\n\n[Run](${runUrl}). Remove the \`maint:no-fix\` label to let it try again.`);
      await gh.addLabels(issue, ['maint:no-fix']);
    }
    await finish();
  };

  const patch = read('.maint/patch.diff');
  if (existsSync('.maint/no-fix.md')) return noFix(read('.maint/no-fix.md').slice(0, 4000));
  if (!patch.trim()) return noFix('The proposed change was empty.');

  const branch = `maint/${spec.task}${issue ? `-${issue}` : ''}-${process.env.GITHUB_RUN_ID ?? Date.now()}`;
  const sh = async (/** @type {string} */ c) => { const r = await run(c); if (r.code !== 0) throw new Error(`${c} failed:\n${r.output.slice(-2000)}`); return r.output; };
  await sh(`git checkout -b ${branch}`);
  await sh('git apply --index --whitespace=nowarn .maint/patch.diff');

  const changes = parseNumstat(await sh('git diff --cached --numstat --no-renames'), await sh('git diff --cached --name-status --no-renames'));
  const guard = checkChanges(changes, { task: spec.task === 'issue' && String(spec.rule ?? '').startsWith('dep.') ? 'deps' : spec.task, config: cfg.guard });
  if (!guard.ok) return noFix(`The change guard stopped it:\n${guard.reasons.map((r) => `- ${r}`).join('\n')}`);

  const title = (spec.task === 'issue' ? `maint: ${String(spec.title).replace(/^\[maint\]\s*/, '')}` : ({ audit: 'maint: security patches from npm audit fix', lint: 'maint: safe lint fixes', docs: 'maint: bring documentation up to date', tests: 'maint: add tests for untested logic' })[/** @type {'audit'} */ (spec.task)] ?? `maint: ${spec.task}`).slice(0, 120);
  await sh('git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -q -m ' + JSON.stringify(`${title}\n\nPrepared by the maintenance pipeline. Run: ${runUrl}`));

  // Build environment from the MAINT_BUILD_ENV secret, written after the commit so it can never be committed.
  const buildEnv = process.env.MAINT_BUILD_ENV ?? '';
  if (buildEnv.trim()) for (const app of cfg.apps) writeFileSync(path.join(app.path, '.env.production.local'), buildEnv);
  const steps = await runChecks(cfg, { changed: changes.map((c) => c.path), secrets: secretValues(buildEnv) });
  const passed = allPassed(steps);
  const sha = (await sh('git rev-parse HEAD')).trim();
  const evidence = renderEvidence(steps, { runUrl, sha });

  await sh(`git push -q origin ${branch}`);
  const draft = !passed || guard.sensitive.length > 0 || guard.architectural || !!spec.sensitive;
  const body = prBody({ spec, summary: read('.maint/summary.md'), guard, evidence, meta, passed, runUrl });
  const pr = await gh.call('POST', '/pulls', { title, head: branch, base, body, draft, maintainer_can_modify: true });
  const labels = ['maint:pr', ...guard.labels, ...(spec.sensitive ? ['security-review-required'] : []), ...(passed ? [] : ['checks-failed'])];
  await gh.addLabels(pr.number, [...new Set(labels)]);
  if (issue) await gh.comment(issue, `Pull request ${pr.html_url} is ready for review${draft ? ' (draft: ' + [!passed && 'checks failed', guard.sensitive.length && 'security-sensitive', guard.architectural && 'large change', spec.sensitive && 'security issue'].filter(Boolean).join(', ') + ')' : ''}.`);
  await finish();
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Opened ${pr.html_url}\n\n${evidence}\n`);
  console.log(`opened ${pr.html_url}`);
}

if (process.argv[1]?.endsWith('verify.mjs')) main().catch(async (e) => { console.error(e); process.exit(1); });
