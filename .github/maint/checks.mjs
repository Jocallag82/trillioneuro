// @ts-check
/**
 * Checks the repository itself, on its default branch, inside GitHub Actions:
 * type errors, lint debt, the CI workflow's status, vulnerable and outdated
 * packages (npm's own data, lockfile-accurate), Next.js releases and Node.js
 * compatibility. Site-level checks (uptime, SSL, SEO, links, builds, database
 * and API errors) come from Portfolio Intelligence through its queue.
 *
 * Each check returns findings plus the list of rules it owns, so the triage
 * step can close issues only for checks that actually ran.
 */
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { run } from './config.mjs';

/** Where the lint check asks eslint to write its JSON report (inside .maint/, which is never committed). */
export const LINT_REPORT = '.maint/eslint-report.json';

/**
 * @typedef {{ rule: string, category: string, severity: string, title: string, detail?: string, evidence?: Record<string, unknown>, key?: string, app?: string }} LocalFinding
 * @typedef {{ name: string, ran: boolean, owns: string[], findings: LocalFinding[], note?: string, stats?: Record<string, unknown> }} CheckResult
 */

// ---------- minimal semver (no dependencies) ----------

/** @returns {[number, number, number] | null} */
export function parseVersion(/** @type {string|null|undefined} */ v) {
  const m = String(v ?? '').trim().replace(/^[v=^~>< ]+/, '').match(/^(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?/);
  if (!m) return null;
  const n = (/** @type {string|undefined} */ s) => (s === undefined || s === 'x' || s === '*' ? 0 : Number(s));
  return [Number(m[1]), n(m[2]), n(m[3])];
}

function cmp(/** @type {number[]} */ a, /** @type {number[]} */ b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** Does version `v` satisfy `range`? Supports ||, spaces (AND), >=, >, <=, <, ^, ~, x-ranges, exact. */
export function satisfies(/** @type {string} */ v, /** @type {string} */ range) {
  const ver = parseVersion(v);
  if (!ver) return false;
  return range.replace(/(>=|<=|>|<|=|\^|~)\s+/g, '$1').split('||').some((alt) => alt.trim().split(/\s+/).filter(Boolean).every((c) => {
    const op = c.match(/^(>=|<=|>|<|\^|~|=)?/)?.[0] ?? '';
    const raw = c.slice(op.length);
    const t = parseVersion(raw);
    if (!t) return raw === '*' || raw === 'x' || raw === '';
    const parts = raw.split('.').filter((p) => p !== 'x' && p !== '*');
    switch (op) {
      case '>=': return cmp(ver, t) >= 0;
      case '>': return cmp(ver, t) > 0;
      case '<=': return cmp(ver, t) <= 0;
      case '<': return cmp(ver, t) < 0;
      case '^': return cmp(ver, t) >= 0 && (t[0] > 0 ? ver[0] === t[0] : t[1] > 0 ? ver[0] === 0 && ver[1] === t[1] : cmp(ver, [0, 0, t[2] + 1]) < 0);
      case '~': return cmp(ver, t) >= 0 && ver[0] === t[0] && (parts.length < 2 || ver[1] === t[1]);
      default:
        if (parts.length === 1) return ver[0] === t[0];
        if (parts.length === 2) return ver[0] === t[0] && ver[1] === t[1];
        return cmp(ver, t) === 0;
    }
  }));
}

/** Node.js end-of-life dates (nodejs.org release schedule). */
export const NODE_EOL = /** @type {Record<number, string>} */ ({ 16: '2023-09-11', 18: '2025-04-30', 20: '2026-04-30', 22: '2027-04-30', 24: '2028-04-30' });

// ---------- checks ----------

/** Type errors on the default branch. */
export async function typecheck(/** @type {import('./config.mjs').MaintConfig} */ cfg, root = process.cwd()) {
  /** @type {CheckResult} */ const res = { name: 'typecheck', ran: true, owns: ['ci.type-errors'], findings: [] };
  for (const app of cfg.apps) {
    if (!app.typecheck) continue;
    const r = await run(app.typecheck, { cwd: path.join(root, app.path), timeoutMs: 15 * 60_000 });
    if (r.timedOut) { res.ran = false; res.note = `typecheck timed out in ${app.path}`; continue; }
    if (r.code === 0) continue;
    const errs = r.output.split('\n').filter((l) => /error TS\d+/.test(l));
    if (!errs.length) { res.ran = false; res.note = `typecheck failed without TS errors in ${app.path} (setup problem?)`; continue; }
    const files = [...new Set(errs.map((l) => l.split('(')[0].trim()))];
    res.findings.push({
      rule: 'ci.type-errors', category: 'tech_debt', severity: 'high', app: app.path, key: app.path,
      title: `${errs.length} TypeScript error${errs.length === 1 ? '' : 's'} on the default branch${app.path === '.' ? '' : ` (${app.path})`}`,
      detail: `Command: \`${app.typecheck}\`\n\n\`\`\`\n${errs.slice(0, 40).join('\n')}\n\`\`\``,
      evidence: { count: errs.length, files: files.slice(0, 50) },
    });
  }
  return res;
}

/** Lint errors (count only; the weekly lint PR handles fixable ones). */
/**
 * Runs eslint over one app and returns its JSON report. The report goes to a file:
 * on a large repository it is many megabytes, more than the captured console output
 * keeps, and stderr warnings would corrupt it.
 * @param {import('./config.mjs').AppConfig} app
 * @returns {Promise<{ report: any[] | null, note: string }>}
 */
export async function eslintReport(app, root = process.cwd()) {
  const cwd = path.join(root, app.path);
  const out = path.join(cwd, LINT_REPORT);
  mkdirSync(path.dirname(out), { recursive: true });
  rmSync(out, { force: true });
  const r = await run(`${app.lint} . --format json --quiet --output-file ${LINT_REPORT}`, { cwd, timeoutMs: 15 * 60_000 });
  try {
    return { report: JSON.parse(readFileSync(out, 'utf8')), note: '' };
  } catch {
    const tail = r.output.trim().split('\n').slice(-3).join(' ').slice(0, 300);
    return { report: null, note: `could not read eslint output in ${app.path}${r.timedOut ? ' (timed out)' : ''}${tail ? `: ${tail}` : ''}` };
  } finally {
    rmSync(out, { force: true });
  }
}

export async function lint(/** @type {import('./config.mjs').MaintConfig} */ cfg, root = process.cwd()) {
  /** @type {CheckResult} */ const res = { name: 'lint', ran: true, owns: ['ci.lint-errors'], findings: [], stats: {} };
  for (const app of cfg.apps) {
    if (!app.lint) continue;
    const { report, note } = await eslintReport(app, root);
    if (!report) { res.ran = false; res.note = note; continue; }
    const errors = report.reduce((a, f) => a + (f.errorCount ?? 0), 0);
    const fixable = report.reduce((a, f) => a + (f.fixableErrorCount ?? 0), 0);
    const files = report.filter((f) => f.errorCount > 0).length;
    /** @type {Record<string, number>} */ const byRule = {};
    for (const f of report) for (const m of f.messages ?? []) if (m.severity === 2) byRule[m.ruleId ?? 'parse'] = (byRule[m.ruleId ?? 'parse'] ?? 0) + 1;
    /** @type {any} */ (res.stats)[app.path] = { errors, fixable, files };
    if (!errors) continue;
    const top = Object.entries(byRule).sort((a, b) => b[1] - a[1]).slice(0, 10);
    res.findings.push({
      rule: 'ci.lint-errors', category: 'tech_debt', severity: errors > 200 ? 'medium' : 'low', app: app.path, key: app.path,
      title: `${errors} lint error${errors === 1 ? '' : 's'} in ${files} file${files === 1 ? '' : 's'}${app.path === '.' ? '' : ` (${app.path})`}, ${fixable} auto-fixable`,
      detail: `Top rules:\n${top.map(([k, v]) => `- \`${k}\`: ${v}`).join('\n')}`,
      evidence: { errors, fixable, files, byRule: Object.fromEntries(top) },
    });
  }
  return res;
}

/** The repository's CI workflow on the default branch (read from the Actions API). */
export async function ciStatus(/** @type {import('./config.mjs').MaintConfig} */ cfg, /** @type {import('./github.mjs').GitHub} */ gh, /** @type {string} */ branch) {
  /** @type {CheckResult} */ const res = { name: 'ci', ran: true, owns: ['ci.default-branch-failing'], findings: [] };
  try {
    const r = await gh.call('GET', `/actions/workflows/${encodeURIComponent(cfg.ciWorkflow)}/runs?branch=${encodeURIComponent(branch)}&per_page=10`);
    const done = (r?.workflow_runs ?? []).filter((/** @type {any} */ w) => w.status === 'completed' && ['success', 'failure', 'timed_out'].includes(w.conclusion));
    const last = done[0];
    if (last && last.conclusion !== 'success') {
      let streak = 0;
      for (const w of done) { if (w.conclusion === 'success') break; streak++; }
      res.findings.push({
        rule: 'ci.default-branch-failing', category: 'deployment', severity: streak >= 3 ? 'high' : 'medium',
        title: `${cfg.ciWorkflow} is failing on ${branch} (${streak} run${streak === 1 ? '' : 's'} in a row)`,
        detail: `Latest failing run: ${last.html_url}\nCommit: ${last.head_sha?.slice(0, 7)} ${String(last.display_title ?? '').slice(0, 120)}`,
        evidence: { runUrl: last.html_url, sha: last.head_sha, streak },
      });
    }
  } catch (e) {
    res.ran = false;
    res.note = `CI status unavailable: ${/** @type {Error} */ (e).message.slice(0, 120)}`;
  }
  return res;
}

/**
 * npm audit in each app, split into what `npm audit fix` can patch without
 * a major upgrade (auto), what needs a major (approval), and build tooling.
 */
export async function audit(/** @type {import('./config.mjs').MaintConfig} */ cfg, root = process.cwd()) {
  /** @type {CheckResult} */ const res = { name: 'audit', ran: true, owns: ['dep.vulnerable', 'dep.vulnerable-major', 'dep.vulnerable-dev'], findings: [] };
  const order = ['info', 'low', 'moderate', 'high', 'critical'];
  const sevMap = /** @type {Record<string,string>} */ ({ critical: 'critical', high: 'high', moderate: 'medium', low: 'low', info: 'info' });
  for (const app of cfg.apps) {
    if (!app.audit || !existsSync(path.join(root, app.path, 'package-lock.json'))) continue;
    const cwd = path.join(root, app.path);
    const [all, prod] = await Promise.all([run('npm audit --json', { cwd, timeoutMs: 120_000 }), run('npm audit --json --omit=dev', { cwd, timeoutMs: 120_000 })]);
    let a, p;
    try { a = JSON.parse(all.output.slice(all.output.indexOf('{'))); p = JSON.parse(prod.output.slice(prod.output.indexOf('{'))); } catch { res.ran = false; res.note = `npm audit output unreadable in ${app.path}`; continue; }
    if (a.error) { res.ran = false; res.note = `npm audit failed in ${app.path}: ${a.error.summary ?? ''}`; continue; }
    const prodNames = new Set(Object.keys(p.vulnerabilities ?? {}));
    /** @type {Record<'fix'|'major'|'dev', {name:string,severity:string,fix:unknown}[]>} */
    const groups = { fix: [], major: [], dev: [] };
    for (const [name, v] of Object.entries(a.vulnerabilities ?? {})) {
      const item = { name, severity: String(/** @type {any} */ (v).severity), fix: /** @type {any} */ (v).fixAvailable };
      if (!prodNames.has(name)) groups.dev.push(item);
      else if (item.fix === true || (item.fix && typeof item.fix === 'object' && !(/** @type {any} */ (item.fix)).isSemVerMajor)) groups.fix.push(item);
      else groups.major.push(item);
    }
    const suffix = app.path === '.' ? '' : ` (${app.path})`;
    const worst = (/** @type {{severity:string}[]} */ xs) => sevMap[xs.map((x) => x.severity).sort((x, y) => order.indexOf(y) - order.indexOf(x))[0]] ?? 'low';
    const list = (/** @type {{name:string,severity:string}[]} */ xs) => xs.map((x) => `- ${x.name} (${x.severity})`).join('\n');
    if (groups.fix.length) res.findings.push({ rule: 'dep.vulnerable', category: 'security', severity: worst(groups.fix), app: app.path, key: app.path,
      title: `${groups.fix.length} runtime package${groups.fix.length === 1 ? '' : 's'} with known vulnerabilities, patchable without a major upgrade${suffix}`,
      detail: `\`npm audit fix\` (no --force) resolves these:\n${list(groups.fix)}`, evidence: { packages: groups.fix } });
    if (groups.major.length) res.findings.push({ rule: 'dep.vulnerable-major', category: 'security', severity: worst(groups.major), app: app.path, key: app.path,
      title: `${groups.major.length} runtime package${groups.major.length === 1 ? '' : 's'} with vulnerabilities that need a major upgrade or have no fix${suffix}`,
      detail: list(groups.major), evidence: { packages: groups.major } });
    if (groups.dev.length) res.findings.push({ rule: 'dep.vulnerable-dev', category: 'security', severity: 'low', app: app.path, key: app.path,
      title: `${groups.dev.length} build-tool package${groups.dev.length === 1 ? '' : 's'} with known vulnerabilities${suffix}`,
      detail: `Development dependencies only; nothing ships.\n${list(groups.dev)}`, evidence: { packages: groups.dev } });
  }
  return res;
}

/** Next.js release drift and Node.js compatibility, per app. */
export async function frameworks(/** @type {import('./config.mjs').MaintConfig} */ cfg, root = process.cwd(), now = new Date(), /** @type {(pkg:string)=>Promise<string|null>} */ latestOf = npmLatest) {
  /** @type {CheckResult} */ const res = { name: 'frameworks', ran: true, owns: ['dep.next-major-behind', 'dep.react-major-behind', 'node.incompatible', 'node.eol'], findings: [] };
  const ciNode = parseVersion(cfg.nodeVersion);
  const nodes = /** @type {{ where: string, version: string }[]} */ ([{ where: `CI (nodeVersion ${cfg.nodeVersion})`, version: cfg.nodeVersion }]);
  const nvmrc = ['.nvmrc', '.node-version'].map((f) => path.join(root, f)).find(existsSync);
  if (nvmrc) nodes.push({ where: path.basename(nvmrc), version: readFileSync(nvmrc, 'utf8').trim() });

  for (const app of cfg.apps) {
    const dir = path.join(root, app.path);
    const suffix = app.path === '.' ? '' : ` (${app.path})`;
    const pkgFile = path.join(dir, 'package.json');
    if (!existsSync(pkgFile)) continue;
    const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
    for (const name of ['next', 'react']) {
      const installedFile = path.join(dir, 'node_modules', name, 'package.json');
      const installed = existsSync(installedFile) ? JSON.parse(readFileSync(installedFile, 'utf8')).version : (pkg.dependencies?.[name] ?? null);
      if (!installed) continue;
      const latest = await latestOf(name).catch(() => null);
      const iv = parseVersion(installed), lv = parseVersion(latest);
      if (!iv || !lv) continue;
      if (lv[0] > iv[0]) res.findings.push({
        rule: `dep.${name}-major-behind`, category: 'dependency', severity: name === 'next' && lv[0] - iv[0] >= 2 ? 'high' : 'medium', app: app.path, key: app.path,
        title: `${name} ${installed} is ${lv[0] - iv[0]} major version${lv[0] - iv[0] === 1 ? '' : 's'} behind ${latest}${suffix}`,
        detail: name === 'next' ? `Upgrade guide: https://nextjs.org/docs/app/guides/upgrading. Codemod: \`npx @next/codemod@latest upgrade latest\`. Minor and patch releases arrive through Dependabot.` : '',
        evidence: { installed, latest },
      });
    }
    // Node: what Next itself requires, what the app declares, what CI and .nvmrc use.
    const nextPkg = path.join(dir, 'node_modules', 'next', 'package.json');
    const nextEngines = existsSync(nextPkg) ? JSON.parse(readFileSync(nextPkg, 'utf8')).engines?.node : null;
    const appEngines = pkg.engines?.node ?? null;
    for (const n of nodes) {
      for (const [label, range] of /** @type {[string, string|null][]} */ ([['Next.js requires', nextEngines], [`${app.path === '.' ? '' : app.path + '/'}package.json engines`, appEngines]])) {
        if (range && !satisfies(n.version, range)) res.findings.push({
          rule: 'node.incompatible', category: 'tech_debt', severity: 'high', app: app.path, key: `${app.path}|${n.where}|${label}`,
          title: `Node ${n.version} in ${n.where} does not satisfy ${label} "${range}"${suffix}`,
          evidence: { node: n.version, where: n.where, range, source: label },
        });
      }
    }
  }
  for (const n of nodes) {
    const major = parseVersion(n.version)?.[0];
    const eol = major ? NODE_EOL[major] : undefined;
    if (!eol) continue;
    const days = Math.round((Date.parse(eol) - now.getTime()) / 86_400_000);
    if (days < 120) res.findings.push({
      rule: 'node.eol', category: 'tech_debt', severity: days < 0 ? 'high' : 'medium', key: n.where,
      title: days < 0 ? `Node ${major} in ${n.where} reached end of life on ${eol}` : `Node ${major} in ${n.where} reaches end of life in ${days} days (${eol})`,
      evidence: { node: n.version, where: n.where, eol },
    });
  }
  if (ciNode === null) res.note = 'nodeVersion is not a version number';
  return res;
}

export async function npmLatest(/** @type {string} */ name) {
  const r = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}/latest`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return null;
  return String((await r.json()).version ?? '') || null;
}
