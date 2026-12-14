#!/usr/bin/env node
// @ts-check
/**
 * Second job of maint-fix.yml: makes the change in the checked-out workspace
 * and saves it as .maint/patch.diff. This job holds no GitHub write token and
 * no build secrets; only the Claude step sees ANTHROPIC_API_KEY.
 *
 *   audit  npm audit fix (never --force) in each app
 *   lint   eslint --fix with the configured fix types, on the files with the
 *          most fixable errors, up to lintFix.maxFiles
 *   issue | docs | tests   Claude Code, headless, with a fixed tool allowlist,
 *          a turn limit and a dollar cap
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, run } from './config.mjs';
import { eslintReport } from './checks.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The task text Claude receives. */
export function taskText(/** @type {any} */ spec) {
  if (spec.task === 'docs') return 'Bring the documentation up to date with the code. Check README.md, docs/ and CHANGELOG.md against the current scripts, environment variable names, routes and setup steps. Fix statements that are now wrong and add what is missing. Edit Markdown files only. Do not invent features, metrics or results.';
  if (spec.task === 'tests') return 'Improve test coverage where it matters most. Find important logic with no tests (pricing, calculations, parsing, validation, data transforms; not UI markup), and add focused unit tests using the test runner the repository already uses. Add or edit test files only. Tests must pass and must test real behaviour, not mocks of the code under test.';
  return `GitHub issue #${spec.issue}: ${spec.title}\n\n${spec.body}`;
}

/** Bash commands Claude may run. */
export function allowedTools(/** @type {import('./config.mjs').MaintConfig} */ cfg, /** @type {any} */ spec) {
  const bash = ['npx tsc', 'npx eslint', 'npx vitest', 'npx next typegen', 'npx prisma generate', 'npm test', 'npm run', 'node --test', 'git diff', 'git status', 'git log', 'ls', 'mkdir -p .maint'];
  if (String(spec.rule ?? '').startsWith('dep.') || String(spec.rule ?? '').startsWith('node.')) bash.push('npm install', 'npm uninstall', 'npx @next/codemod');
  return ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'TodoWrite', ...bash.map((b) => `Bash(${b}:*)`)].join(',');
}

export function buildPrompt(/** @type {import('./config.mjs').MaintConfig} */ cfg, /** @type {any} */ spec, template = readFileSync(path.join(here, 'prompts', 'fix.md'), 'utf8')) {
  const checks = cfg.apps.flatMap((a) => [a.typecheck, a.lint && `${a.lint} <changed files>`, a.test].filter(Boolean).map((c) => `   - \`${a.path === '.' ? '' : `cd ${a.path} && `}${c}\``)).join('\n');
  const deps = String(spec.rule ?? '').startsWith('dep.') || String(spec.rule ?? '').startsWith('node.')
    ? 'This is a dependency or runtime task: change package versions only as the task requires, with `npm install`, and follow the package\'s upgrade guide.'
    : 'Never add, remove or upgrade dependencies.';
  return template.replace('{{TASK}}', taskText(spec)).replace('{{CHECKS}}', checks).replace('{{DEPS_RULE}}', deps);
}

async function main() {
  const cfg = loadConfig();
  const spec = JSON.parse(readFileSync('.maint/task.json', 'utf8'));
  mkdirSync('.maint', { recursive: true });
  /** @type {Record<string, unknown>} */
  const meta = { task: spec.task, issue: spec.issue, startedAt: new Date().toISOString() };

  if (spec.task === 'audit') {
    const notes = [];
    for (const app of cfg.apps.filter((a) => a.audit && existsSync(path.join(a.path, 'package-lock.json')))) {
      const r = await run('npm audit fix --no-fund', { cwd: app.path, timeoutMs: 10 * 60_000 });
      notes.push(`- \`${app.path}\`: npm audit fix exited ${r.code}\n\n\`\`\`\n${r.output.split('\n').slice(-15).join('\n')}\n\`\`\``);
    }
    writeFileSync('.maint/summary.md', `## Root cause\n\nInstalled package versions have published security advisories, and newer versions within the allowed semver ranges fix them.\n\n## Fix\n\n\`npm audit fix\` (without \`--force\`), so only semver-compatible versions changed. No major upgrades.\n\n${notes.join('\n')}\n\n## Risk\n\nLow: patch and minor versions only. Review the lockfile diff for unexpected packages.\n\n## Verification\n\nSee the checks below.\n`);
  } else if (spec.task === 'lint') {
    const notes = [];
    let budget = cfg.lintFix.maxFiles;
    for (const app of cfg.apps.filter((a) => a.lint)) {
      if (budget <= 0) break;
      const { report, note } = await eslintReport(app);
      if (!report) { notes.push(`- \`${app.path}\`: ${note}`); continue; }
      const files = report.filter((/** @type {any} */ f) => f.fixableErrorCount + f.fixableWarningCount > 0)
        .sort((/** @type {any} */ a, /** @type {any} */ b) => b.fixableErrorCount - a.fixableErrorCount).slice(0, budget)
        .map((/** @type {any} */ f) => path.relative(path.resolve(app.path), f.filePath).replace(/\\/g, '/'));
      if (!files.length) continue;
      budget -= files.length;
      const fx = await run(`${app.lint} --fix --fix-type ${cfg.lintFix.fixTypes.join(',')} ${files.map((f) => JSON.stringify(f)).join(' ')}`, { cwd: app.path, timeoutMs: 15 * 60_000 });
      notes.push(`- \`${app.path}\`: ${files.length} file(s), eslint exited ${fx.code}`);
    }
    writeFileSync('.maint/summary.md', `## Root cause\n\nLint rule violations that have automatic fixes.\n\n## Fix\n\n\`eslint --fix --fix-type ${cfg.lintFix.fixTypes.join(',')}\` on the files with the most fixable problems (at most ${cfg.lintFix.maxFiles}). Only the rules' own fixers ran; no manual edits.\n\n${notes.join('\n')}\n\n## Risk\n\nLow: fix types ${cfg.lintFix.fixTypes.join(', ')} do not change behaviour by design. Review the diff.\n\n## Verification\n\nSee the checks below.\n`);
  } else {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set for this repository');
    const prompt = buildPrompt(cfg, spec);
    writeFileSync('.maint/prompt.md', prompt);
    // The prompt is read from the file by the shell, so no task text is ever
    // interpolated into the command line.
    const cmd = [
      'claude', '-p', '"$(cat .maint/prompt.md)"',
      '--output-format', 'json',
      '--max-turns', String(cfg.ai.maxTurns),
      '--max-budget-usd', String(cfg.ai.maxBudgetUsd),
      '--no-session-persistence',
      '--strict-mcp-config',
      '--allowedTools', JSON.stringify(allowedTools(cfg, spec)),
      '--disallowedTools', '"WebFetch,WebSearch,Bash(git push:*),Bash(git commit:*),Bash(git checkout:*),Bash(git reset:*),Bash(curl:*),Bash(wget:*),Bash(gh:*)"',
    ].join(' ');
    const r = await run(cmd, { timeoutMs: 50 * 60_000 });
    let result = null;
    try { result = JSON.parse(r.output.slice(r.output.indexOf('{'), r.output.lastIndexOf('}') + 1)); } catch { /* reported below */ }
    Object.assign(meta, { exitCode: r.code, timedOut: r.timedOut, costUsd: result?.total_cost_usd ?? null, turns: result?.num_turns ?? null, isError: result?.is_error ?? null, subtype: result?.subtype ?? null });
    writeFileSync('.maint/claude-result.txt', String(result?.result ?? r.output.slice(-4000)));
    if (!existsSync('.maint/summary.md') && !existsSync('.maint/no-fix.md')) {
      writeFileSync('.maint/no-fix.md', `Claude Code finished without a summary (exit ${r.code}${r.timedOut ? ', timed out' : ''}, ${meta.subtype ?? 'unknown result'}). Treating as no fix.\n`);
    }
  }

  // Save the change. Nothing under .maint/ is part of it.
  await run('git add -A -- . ":(exclude).maint"');
  const diff = await run('git diff --cached --binary --no-renames');
  writeFileSync('.maint/patch.diff', diff.output);
  writeFileSync('.maint/meta.json', JSON.stringify({ ...meta, finishedAt: new Date().toISOString(), patchBytes: diff.output.length }, null, 2));
  console.log(`patch: ${diff.output.length} bytes`);
}

if (process.argv[1]?.endsWith('propose.mjs')) main().catch((e) => { console.error(e); process.exit(1); });
