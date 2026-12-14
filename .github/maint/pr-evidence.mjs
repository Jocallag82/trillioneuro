#!/usr/bin/env node
// @ts-check
/**
 * maint-verify.yml: on every pull request (Dependabot's included), run the
 * type check, lint on the changed files, tests and the production build, and
 * keep one evidence comment on the PR up to date. Pull requests never deploy,
 * so this is the only place a dependency update is built before merge.
 * Exits non-zero when a check fails, so the PR shows a red check.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, run, secretValues } from './config.mjs';
import { allPassed, renderEvidence, runChecks } from './evidence.mjs';
import { GitHub } from './github.mjs';

async function main() {
  const cfg = loadConfig();
  const event = JSON.parse(readFileSync(String(process.env.GITHUB_EVENT_PATH), 'utf8'));
  const pr = event.pull_request;
  if (!pr) throw new Error('not a pull_request event');
  const diff = await run(`git diff --name-only --no-renames ${pr.base.sha} HEAD`);
  const changed = diff.code === 0 ? diff.output.split('\n').map((s) => s.trim()).filter(Boolean) : undefined;
  const buildEnv = process.env.MAINT_BUILD_ENV ?? '';
  if (buildEnv.trim()) for (const app of cfg.apps) writeFileSync(path.join(app.path, '.env.production.local'), buildEnv);
  const steps = await runChecks(cfg, { changed, secrets: secretValues(buildEnv) });
  const runUrl = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  const evidence = renderEvidence(steps, { runUrl, sha: pr.head.sha });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, evidence + '\n');
  try {
    await new GitHub().upsertComment(pr.number, '<!-- maint:evidence -->', `${evidence}\n\n<!-- maint:evidence -->`);
  } catch (e) {
    console.log(`Could not comment (read-only token?): ${/** @type {Error} */ (e).message.slice(0, 200)}`);
  }
  if (!allPassed(steps)) { console.log('One or more checks failed.'); process.exit(1); }
}

main().catch((e) => { console.error(e); process.exit(1); });
