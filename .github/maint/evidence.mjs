// @ts-check
/**
 * Runs the repository's checks and renders the results as pull-request
 * evidence. Used by maint-fix (after a change) and maint-verify (on every
 * pull request, Dependabot's included).
 */
import path from 'node:path';
import { clean, run } from './config.mjs';

/**
 * @typedef {{ app: string, name: string, command: string, code: number|null, ms: number, tail: string, skipped?: string }} StepResult
 */

/**
 * @param {import('./config.mjs').MaintConfig} cfg
 * @param {{ changed?: string[], secrets?: string[], root?: string, build?: boolean, install?: boolean }} o
 * @returns {Promise<StepResult[]>}
 */
export async function runChecks(cfg, o = {}) {
  const root = o.root ?? process.cwd();
  /** @type {StepResult[]} */ const out = [];
  for (const app of cfg.apps) {
    const cwd = path.join(root, app.path);
    const prefix = app.path === '.' ? '' : `${app.path}/`;
    const changed = (o.changed ?? []).filter((f) => !prefix || f.startsWith(prefix)).map((f) => f.slice(prefix.length)).filter((f) => /\.(c|m)?(j|t)sx?$/.test(f));
    // A change in one app of a multi-app repo does not need the other apps checked.
    if (o.changed && cfg.apps.length > 1 && !o.changed.some((f) => !prefix || f.startsWith(prefix))) continue;
    const steps = /** @type {[string, string|null][]} */ ([
      ['Install', o.install === false ? null : app.install],
      ['Type check', app.typecheck],
      ['Lint (changed files)', app.lint && changed.length ? `${app.lint} --quiet ${changed.map((f) => JSON.stringify(f)).join(' ')}` : null],
      ['Tests', app.test],
      ['Production build', o.build === false ? null : app.build],
    ]);
    let installFailed = false;
    for (const [name, command] of steps) {
      if (!command) continue;
      if (installFailed) { out.push({ app: app.path, name, command, code: null, ms: 0, tail: '', skipped: 'install failed' }); continue; }
      const r = await run(command, { cwd, timeoutMs: name === 'Production build' ? 40 * 60_000 : 20 * 60_000 });
      const tail = clean(r.output, o.secrets).split('\n').filter((l) => l.trim()).slice(-40).join('\n');
      out.push({ app: app.path, name, command, code: r.code, ms: r.ms, tail: r.timedOut ? `${tail}\n(timed out)` : tail });
      if (name === 'Install' && r.code !== 0) installFailed = true;
    }
  }
  return out;
}

export function allPassed(/** @type {StepResult[]} */ steps) {
  return steps.length > 0 && steps.every((s) => s.code === 0 || s.skipped);
}

/** Markdown table plus collapsible logs of the failures (and a tail of the build). */
export function renderEvidence(/** @type {StepResult[]} */ steps, /** @type {{ runUrl?: string, sha?: string }} */ ctx = {}) {
  const multi = new Set(steps.map((s) => s.app)).size > 1;
  const icon = (/** @type {StepResult} */ s) => (s.skipped ? '⏭️ skipped' : s.code === 0 ? '✅ pass' : '❌ fail');
  const rows = steps.map((s) => `| ${multi ? `\`${s.app}\` ` : ''}${s.name} | ${icon(s)} | ${(s.ms / 1000).toFixed(0)} s | \`${s.command.length > 80 ? s.command.slice(0, 77) + '...' : s.command}\` |`);
  const logs = steps.filter((s) => (s.code !== 0 && !s.skipped) || s.name === 'Production build')
    .map((s) => `<details><summary>${s.name}${multi ? ` (${s.app})` : ''}: last lines</summary>\n\n\`\`\`text\n${s.tail.slice(-6000)}\n\`\`\`\n</details>`);
  return [
    `### Test evidence${ctx.sha ? ` for \`${ctx.sha.slice(0, 7)}\`` : ''}`,
    '',
    '| Check | Result | Time | Command |', '|---|---|---|---|',
    ...rows,
    '',
    ...logs,
    ctx.runUrl ? `\nFull logs: ${ctx.runUrl}` : '',
  ].join('\n');
}
