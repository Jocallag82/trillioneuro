// @ts-check
/**
 * Reads and validates .maintenance.json, the one file a repository needs to
 * join the maintenance system. Everything not set falls back to DEFAULTS.
 */
import { readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

/**
 * @typedef {{ path: string, install: string, typecheck: string|null, lint: string|null, test: string|null, build: string|null, audit: boolean }} AppConfig
 * @typedef {{ url: string, expectStatus?: number, maxMs?: number, contains?: string }} Probe
 * @typedef {{
 *   nodeVersion: string,
 *   runners: { heavy: string|string[], heavyShell: string, ai: string|string[] },
 *   apps: AppConfig[],
 *   ciWorkflow: string,
 *   issues: { minSeverity: string, maxNewPerRun: number },
 *   ai: { enabled: boolean, maxOpenPrs: number, maxRunsPerWeek: number, maxTurns: number, maxBudgetUsd: number, claudeCodeVersion: string, tasks: { docs: boolean, tests: boolean } },
 *   lintFix: { enabled: boolean, maxFiles: number, fixTypes: string[] },
 *   auditFix: { enabled: boolean },
 *   guard: import('./guard.mjs').GuardConfig,
 *   probes: Probe[],
 *   databases: string[],
 *   autoMerge: { enabled: boolean, dependabot: boolean, maintTasks: string[], denyPackages: string[], allowZeroMinor: boolean, maxPerRun: number, ignoreChecks: string[] },
 *   deploy: { teamId: string, rollback: boolean, rounds: number, gapSec: number, settleSec: number, projects: Record<string, { probes: Probe[] }> },
 * }} MaintConfig
 */

/** @type {MaintConfig} */
export const DEFAULTS = {
  nodeVersion: '22',
  runners: { heavy: 'ubuntu-latest', heavyShell: '', ai: 'ubuntu-latest' },
  apps: [{ path: '.', install: 'npm ci --no-audit --no-fund', typecheck: 'npx tsc --noEmit', lint: 'npx eslint', test: 'npm test', build: 'npm run build', audit: true }],
  ciWorkflow: 'ci.yml',
  issues: { minSeverity: 'medium', maxNewPerRun: 8 },
  ai: { enabled: true, maxOpenPrs: 3, maxRunsPerWeek: 8, maxTurns: 60, maxBudgetUsd: 4, claudeCodeVersion: '2.1.346', tasks: { docs: false, tests: false } },
  lintFix: { enabled: true, maxFiles: 40, fixTypes: ['suggestion', 'layout'] },
  auditFix: { enabled: true },
  guard: {},
  probes: [],
  databases: [],
  // Deterministic fixes only; payment SDKs never update by themselves.
  autoMerge: { enabled: true, dependabot: true, maintTasks: ['audit', 'lint'], denyPackages: ['stripe', '@stripe/*', '@paddle/*', 'paddle*'], allowZeroMinor: true, maxPerRun: 3, ignoreChecks: [] },
  deploy: { teamId: '', rollback: true, rounds: 3, gapSec: 40, settleSec: 45, projects: {} },
};

const SEV = ['critical', 'high', 'medium', 'low', 'info'];

/** @param {unknown} raw @returns {MaintConfig} */
export function normalizeConfig(raw) {
  /** @type {string[]} */ const errors = [];
  const r = /** @type {Record<string, any>} */ (raw && typeof raw === 'object' ? raw : {});
  const str = (/** @type {unknown} */ v, /** @type {string} */ name, /** @type {string|null} */ dflt) => {
    if (v === undefined) return dflt;
    if (v === null) return null;
    if (typeof v !== 'string' || !v.trim()) { errors.push(`${name} must be a non-empty string or null`); return dflt; }
    return v;
  };
  const num = (/** @type {unknown} */ v, /** @type {string} */ name, /** @type {number} */ dflt, min = 0, max = 1e6) => {
    if (v === undefined) return dflt;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) { errors.push(`${name} must be a number from ${min} to ${max}`); return dflt; }
    return v;
  };
  const bool = (/** @type {unknown} */ v, /** @type {string} */ name, /** @type {boolean} */ dflt) => {
    if (v === undefined) return dflt;
    if (typeof v !== 'boolean') { errors.push(`${name} must be true or false`); return dflt; }
    return v;
  };
  const runner = (/** @type {unknown} */ v, /** @type {string} */ name, /** @type {string|string[]} */ dflt) => {
    if (v === undefined) return dflt;
    if (typeof v === 'string' && v) return v;
    if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string' && x)) return v;
    errors.push(`${name} must be a runner label or a list of labels`);
    return dflt;
  };

  const d = DEFAULTS;
  const appsRaw = r.apps === undefined ? d.apps : r.apps;
  if (!Array.isArray(appsRaw) || !appsRaw.length) errors.push('apps must be a non-empty list');
  const apps = (Array.isArray(appsRaw) ? appsRaw : d.apps).map((a, i) => {
    const p = String(a?.path ?? '.');
    if (path.isAbsolute(p) || p.split(/[\\/]/).includes('..')) errors.push(`apps[${i}].path must stay inside the repository`);
    return {
      path: p.replace(/\\/g, '/').replace(/\/$/, '') || '.',
      install: /** @type {string} */ (str(a?.install, `apps[${i}].install`, d.apps[0].install) ?? d.apps[0].install),
      typecheck: str(a?.typecheck, `apps[${i}].typecheck`, d.apps[0].typecheck),
      lint: str(a?.lint, `apps[${i}].lint`, d.apps[0].lint),
      test: str(a?.test, `apps[${i}].test`, d.apps[0].test),
      build: str(a?.build, `apps[${i}].build`, d.apps[0].build),
      audit: bool(a?.audit, `apps[${i}].audit`, true),
    };
  });

  const minSeverity = r.issues?.minSeverity ?? d.issues.minSeverity;
  if (!SEV.includes(minSeverity)) errors.push(`issues.minSeverity must be one of ${SEV.join(', ')}`);
  const fixTypes = r.lintFix?.fixTypes ?? d.lintFix.fixTypes;
  if (!Array.isArray(fixTypes) || !fixTypes.every((t) => ['problem', 'suggestion', 'layout', 'directive'].includes(t))) errors.push('lintFix.fixTypes must list eslint fix types');
  const probes = r.probes ?? [];
  if (!Array.isArray(probes) || !probes.every((p) => typeof p?.url === 'string' && /^https:\/\//.test(p.url))) errors.push('probes must be a list of { url: "https://..." }');

  const validProbes = (/** @type {unknown} */ ps) => Array.isArray(ps) && ps.every((p) => typeof p?.url === 'string' && /^https:\/\//.test(p.url));
  const projectsRaw = r.deploy?.projects ?? {};
  /** @type {Record<string, { probes: Probe[] }>} */ const deployProjects = {};
  if (projectsRaw && typeof projectsRaw === 'object' && !Array.isArray(projectsRaw)) {
    for (const [name, v] of Object.entries(projectsRaw)) {
      if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name) || !validProbes(/** @type {any} */ (v)?.probes)) { errors.push(`deploy.projects.${name} must be { probes: [{ url: "https://..." }] }`); continue; }
      deployProjects[name] = { probes: /** @type {any} */ (v).probes };
    }
  } else errors.push('deploy.projects must map Vercel project names to { probes }');
  const strList = (/** @type {unknown} */ v, /** @type {string} */ name, /** @type {string[]} */ dflt) => {
    if (v === undefined) return dflt;
    if (Array.isArray(v) && v.every((x) => typeof x === 'string' && x)) return v;
    errors.push(`${name} must be a list of strings`); return dflt;
  };

  const cfg = {
    nodeVersion: String(r.nodeVersion ?? d.nodeVersion),
    runners: {
      heavy: runner(r.runners?.heavy, 'runners.heavy', d.runners.heavy),
      heavyShell: String(r.runners?.heavyShell ?? ''),
      ai: runner(r.runners?.ai, 'runners.ai', d.runners.ai),
    },
    apps,
    ciWorkflow: /** @type {string} */ (str(r.ciWorkflow, 'ciWorkflow', d.ciWorkflow) ?? d.ciWorkflow),
    issues: { minSeverity, maxNewPerRun: num(r.issues?.maxNewPerRun, 'issues.maxNewPerRun', d.issues.maxNewPerRun, 0, 50) },
    ai: {
      enabled: bool(r.ai?.enabled, 'ai.enabled', d.ai.enabled),
      maxOpenPrs: num(r.ai?.maxOpenPrs, 'ai.maxOpenPrs', d.ai.maxOpenPrs, 0, 20),
      maxRunsPerWeek: num(r.ai?.maxRunsPerWeek, 'ai.maxRunsPerWeek', d.ai.maxRunsPerWeek, 0, 100),
      maxTurns: num(r.ai?.maxTurns, 'ai.maxTurns', d.ai.maxTurns, 5, 200),
      maxBudgetUsd: num(r.ai?.maxBudgetUsd, 'ai.maxBudgetUsd', d.ai.maxBudgetUsd, 0.5, 50),
      claudeCodeVersion: String(r.ai?.claudeCodeVersion ?? d.ai.claudeCodeVersion),
      tasks: { docs: bool(r.ai?.tasks?.docs, 'ai.tasks.docs', false), tests: bool(r.ai?.tasks?.tests, 'ai.tasks.tests', false) },
    },
    lintFix: {
      enabled: bool(r.lintFix?.enabled, 'lintFix.enabled', d.lintFix.enabled),
      maxFiles: num(r.lintFix?.maxFiles, 'lintFix.maxFiles', d.lintFix.maxFiles, 1, 500),
      fixTypes: Array.isArray(fixTypes) ? fixTypes : d.lintFix.fixTypes,
    },
    auditFix: { enabled: bool(r.auditFix?.enabled, 'auditFix.enabled', d.auditFix.enabled) },
    guard: {
      forbidden: Array.isArray(r.guard?.forbidden) ? r.guard.forbidden.map(String) : [],
      sensitive: Array.isArray(r.guard?.sensitive) ? r.guard.sensitive.map(String) : [],
      maxFiles: r.guard?.maxFiles === undefined ? undefined : num(r.guard.maxFiles, 'guard.maxFiles', 15, 1, 500),
      maxLines: r.guard?.maxLines === undefined ? undefined : num(r.guard.maxLines, 'guard.maxLines', 600, 10, 100000),
    },
    probes: Array.isArray(probes) ? probes : [],
    databases: Array.isArray(r.databases) ? r.databases.map(String) : [],
    autoMerge: {
      enabled: bool(r.autoMerge?.enabled, 'autoMerge.enabled', d.autoMerge.enabled),
      dependabot: bool(r.autoMerge?.dependabot, 'autoMerge.dependabot', d.autoMerge.dependabot),
      maintTasks: strList(r.autoMerge?.maintTasks, 'autoMerge.maintTasks', d.autoMerge.maintTasks).filter((t) => t === 'audit' || t === 'lint'),
      // Repository entries add to the payment defaults; they never replace them.
      denyPackages: [...new Set([...d.autoMerge.denyPackages, ...strList(r.autoMerge?.denyPackages, 'autoMerge.denyPackages', [])])],
      allowZeroMinor: bool(r.autoMerge?.allowZeroMinor, 'autoMerge.allowZeroMinor', d.autoMerge.allowZeroMinor),
      maxPerRun: num(r.autoMerge?.maxPerRun, 'autoMerge.maxPerRun', d.autoMerge.maxPerRun, 1, 20),
      ignoreChecks: strList(r.autoMerge?.ignoreChecks, 'autoMerge.ignoreChecks', d.autoMerge.ignoreChecks).filter((n) => n.trim() && n.trim() !== '*'),
    },
    deploy: {
      teamId: String(r.deploy?.teamId ?? ''),
      rollback: bool(r.deploy?.rollback, 'deploy.rollback', d.deploy.rollback),
      rounds: num(r.deploy?.rounds, 'deploy.rounds', d.deploy.rounds, 1, 10),
      gapSec: num(r.deploy?.gapSec, 'deploy.gapSec', d.deploy.gapSec, 5, 300),
      settleSec: num(r.deploy?.settleSec, 'deploy.settleSec', d.deploy.settleSec, 0, 600),
      projects: deployProjects,
    },
  };
  if (cfg.deploy.teamId && !/^team_[A-Za-z0-9]+$/.test(cfg.deploy.teamId)) errors.push('deploy.teamId must be a Vercel team id (team_...)');
  if (r.databases !== undefined && !(Array.isArray(r.databases) && r.databases.every((x) => typeof x === 'string' && /^[a-z0-9_]+$/i.test(x)))) errors.push('databases must list read-only connection names (DQ_DB_<NAME>)');
  if (!/^[0-9a-z.\-]+$/i.test(cfg.ai.claudeCodeVersion)) errors.push('ai.claudeCodeVersion must be a version number');
  if (errors.length) throw new Error(`.maintenance.json is invalid:\n- ${errors.join('\n- ')}`);
  return cfg;
}

export function loadConfig(root = process.cwd()) {
  const file = path.join(root, '.maintenance.json');
  if (!existsSync(file)) throw new Error(`No .maintenance.json in ${root}`);
  return normalizeConfig(JSON.parse(readFileSync(file, 'utf8')));
}

/**
 * Runs a shell command and resolves with its exit code and combined output.
 * MAINT_SHELL selects the shell (Git Bash on the Windows self-hosted runner);
 * otherwise the platform shell is used.
 * @param {string} cmd
 * @param {{ cwd?: string, timeoutMs?: number, env?: Record<string,string|undefined> }} [o]
 * @returns {Promise<{ code: number, output: string, ms: number, timedOut: boolean }>}
 */
export function run(cmd, o = {}) {
  const started = Date.now();
  return new Promise((resolve) => {
    const shell = process.env.MAINT_SHELL;
    const child = shell
      ? spawn(shell, ['-c', cmd], { cwd: o.cwd, env: { ...process.env, ...o.env, CI: 'true', FORCE_COLOR: '0' } })
      : spawn(cmd, { cwd: o.cwd, shell: true, env: { ...process.env, ...o.env, CI: 'true', FORCE_COLOR: '0' } });
    /** @type {Buffer[]} */ const chunks = [];
    let size = 0;
    const keep = (/** @type {Buffer} */ b) => { chunks.push(b); size += b.length; while (size > 4_000_000 && chunks.length > 1) size -= /** @type {Buffer} */ (chunks.shift()).length; };
    child.stdout?.on('data', keep);
    child.stderr?.on('data', keep);
    let timedOut = false;
    const t = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, o.timeoutMs ?? 20 * 60_000);
    child.on('close', (code) => {
      clearTimeout(t);
      resolve({ code: timedOut ? 124 : code ?? 1, output: Buffer.concat(chunks).toString('utf8'), ms: Date.now() - started, timedOut });
    });
    child.on('error', (e) => { clearTimeout(t); resolve({ code: 127, output: String(e), ms: Date.now() - started, timedOut: false }); });
  });
}

/** Removes ANSI colour codes and masks every secret value given. */
export function clean(/** @type {string} */ text, /** @type {string[]} */ secrets = []) {
  let out = text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
  for (const s of secrets) if (s && s.length >= 6) out = out.split(s).join('***');
  return out;
}

/** Values from a dotenv-style text, for masking. */
export function secretValues(/** @type {string} */ dotenv) {
  return dotenv.split(/\r?\n/).map((l) => l.match(/^\s*[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/)?.[1]?.trim().replace(/^['"]|['"]$/g, '') ?? '').filter((v) => v.length >= 6);
}
