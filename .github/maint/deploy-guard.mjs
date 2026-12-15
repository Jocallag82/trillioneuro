// @ts-check
/**
 * Deploy guard: watches every production release and undoes a bad one.
 *
 * Runs on the `deployment_status` event Vercel sends when a production
 * deployment is ready. It probes the project's public URLs a few times; if
 * most rounds fail it rolls production back to the previous good deployment
 * (Vercel Instant Rollback) and re-probes:
 *
 *   healthy after rollback   the release was the cause; production stays on
 *                            the previous deployment and an issue says why.
 *   still failing            the outage is not the release (database, DNS,
 *                            a third party); the release is promoted back so
 *                            later deploys keep going live, and an issue opens.
 *
 * After a rollback Vercel stops promoting new production deployments by
 * itself; the guard promotes the next ready one, then probes it the same way.
 * Without VERCEL_TOKEN it only probes and opens the issue.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { loadConfig } from './config.mjs';
import { GitHub } from './github.mjs';

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** Vercel project name from a GitHub environment such as "Production – rateme-ie". */
export function projectFromEnvironment(/** @type {string} */ env, /** @type {string[]} */ known) {
  const m = String(env).match(/^production(?:\s*[–—-]\s*(.+))?$/i);
  if (!m) return null;
  if (m[1]) return m[1].trim();
  return known.length === 1 ? known[0] : null;
}

/**
 * A URL is failing when most rounds failed it. A Vercel bot checkpoint
 * (`challenged`) proves the edge answered but hides the site, so it never
 * counts as a failure; when every answer was a checkpoint the result is
 * inconclusive and nothing is rolled back.
 * @param {{ url: string, ok: boolean, challenged?: boolean }[][]} rounds  probe results, one array per round
 * @returns {{ healthy: boolean, failing: string[], inconclusive: boolean }}
 */
export function verdict(rounds) {
  const threshold = Math.floor(rounds.length / 2) + 1;
  /** @type {Map<string, number>} */ const fails = new Map();
  const all = rounds.flat();
  for (const p of all) if (!p.ok && !p.challenged) fails.set(p.url, (fails.get(p.url) ?? 0) + 1);
  const failing = [...fails].filter(([, n]) => n >= threshold).map(([u]) => u);
  const inconclusive = all.length > 0 && all.every((p) => p.challenged);
  return { healthy: failing.length === 0, failing, inconclusive };
}

/** The newest READY production deployment created before `current`. */
export function pickPrevious(/** @type {{ uid: string, createdAt: number, readyState?: string, state?: string }[]} */ list, /** @type {{ id: string, createdAt: number }} */ current) {
  return list
    .filter((d) => d.uid !== current.id && d.createdAt < current.createdAt && (d.readyState ?? d.state) === 'READY')
    .sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
}

/** @param {import('./config.mjs').Probe} p */
async function probe(p) {
  const started = Date.now();
  try {
    const res = await fetch(p.url, { redirect: 'follow', signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'portfolio-deploy-guard/1.0', 'Cache-Control': 'no-cache' } });
    // Vercel's bot checkpoint (Attack Challenge Mode, bot protection) answers scripts with 403/429.
    const challenged = res.headers.get('x-vercel-mitigated') === 'challenge';
    const text = p.contains && !challenged ? await res.text() : '';
    const ok = !challenged && res.status === (p.expectStatus ?? 200) && (!p.contains || text.includes(p.contains));
    return { url: p.url, ok, challenged, detail: challenged ? `${res.status} Vercel checkpoint (site hidden from scripts)` : `${res.status} in ${Date.now() - started} ms${p.contains && !text.includes(p.contains) ? `, missing "${p.contains}"` : ''}` };
  } catch (e) {
    return { url: p.url, ok: false, challenged: false, detail: `no answer (${/** @type {Error} */ (e).name})` };
  }
}

async function probeRounds(/** @type {import('./config.mjs').Probe[]} */ probes, /** @type {number} */ rounds, /** @type {number} */ gapMs) {
  const out = [];
  for (let i = 0; i < rounds; i++) {
    if (i) await sleep(gapMs);
    out.push(await Promise.all(probes.map(probe)));
  }
  return out;
}

class Vercel {
  constructor(/** @type {string} */ token, /** @type {string} */ teamId) { this.token = token; this.teamId = teamId; }
  async call(/** @type {string} */ method, /** @type {string} */ path) {
    const sep = path.includes('?') ? '&' : '?';
    const res = await fetch(`https://api.vercel.com${path}${sep}teamId=${encodeURIComponent(this.teamId)}`, { method, headers: { Authorization: `Bearer ${this.token}` } });
    const text = await res.text();
    if (!res.ok) throw new Error(`Vercel ${method} ${path.split('?')[0]} → ${res.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }
  deployment(/** @type {string} */ idOrHost) { return this.call('GET', `/v13/deployments/${encodeURIComponent(idOrHost)}`); }
  project(/** @type {string} */ id) { return this.call('GET', `/v9/projects/${encodeURIComponent(id)}`); }
  async productionList(/** @type {string} */ projectId) { return (await this.call('GET', `/v6/deployments?projectId=${encodeURIComponent(projectId)}&target=production&state=READY&limit=20`))?.deployments ?? []; }
  rollback(/** @type {string} */ projectId, /** @type {string} */ deploymentId, /** @type {string} */ why) { return this.call('POST', `/v1/projects/${encodeURIComponent(projectId)}/rollback/${encodeURIComponent(deploymentId)}?description=${encodeURIComponent(why.slice(0, 200))}`); }
  promote(/** @type {string} */ projectId, /** @type {string} */ deploymentId) { return this.call('POST', `/v10/projects/${encodeURIComponent(projectId)}/promote/${encodeURIComponent(deploymentId)}`); }
}

async function main() {
  const cfg = loadConfig();
  const event = JSON.parse(readFileSync(String(process.env.GITHUB_EVENT_PATH), 'utf8'));
  const st = event.deployment_status ?? {};
  const env = String(st.environment ?? event.deployment?.environment ?? '');
  if (st.state !== 'success') return console.log(`deployment state ${st.state}: nothing to check`);
  const projects = cfg.deploy.projects;
  const name = projectFromEnvironment(env, Object.keys(projects));
  if (!name) return console.log(`environment "${env}" is not a production deployment of a known project`);
  const pc = projects[name];
  if (!pc || !pc.probes.length) return console.log(`no probes configured for project ${name}: nothing to check`);

  const gh = new GitHub();
  const lines = [`Project **${name}**, commit \`${String(event.deployment?.sha ?? '').slice(0, 7)}\`, deployment ${st.environment_url ?? st.target_url ?? '?'}.`];
  const log = (/** @type {string} */ s) => { console.log(s); lines.push(`- ${s}`); };
  const token = process.env.VERCEL_TOKEN ?? '';
  const vercel = token && cfg.deploy.teamId ? new Vercel(token, cfg.deploy.teamId) : null;
  const { rounds, gapSec, settleSec } = cfg.deploy;

  await sleep(settleSec * 1000);

  /** @type {{ id: string, projectId: string, createdAt: number } | null} */ let dep = null;
  if (vercel) {
    const host = new URL(String(st.environment_url ?? st.target_url)).host;
    const d = await vercel.deployment(host);
    dep = { id: d.id, projectId: d.projectId, createdAt: Number(d.createdAt) };
    const serving = await vercel.deployment(new URL(pc.probes[0].url).host).catch(() => null);
    if (serving?.id !== dep.id) {
      const project = await vercel.project(dep.projectId);
      const newest = (await vercel.productionList(dep.projectId)).sort((/** @type {any} */ a, /** @type {any} */ b) => b.createdAt - a.createdAt)[0];
      if (project.lastRollbackTarget && newest?.uid === dep.id) {
        log('production was rolled back earlier; promoting this release, then checking it');
        await vercel.promote(dep.projectId, dep.id);
        await sleep(settleSec * 1000);
      } else {
        return console.log('this deployment is not serving production (a newer one is, or it was not promoted): nothing to check');
      }
    }
  }

  const first = await probeRounds(pc.probes, rounds, gapSec * 1000);
  const v = verdict(first);
  if (v.healthy) {
    log(v.inconclusive
      ? `inconclusive: every answer was a Vercel bot checkpoint, so the release cannot be checked from a script (no rollback). Probe a path the firewall lets through, such as a health endpoint.`
      : `healthy: ${pc.probes.length} URL(s) answered in ${rounds} round(s)`);
    await closeIncident(gh, name, `Release \`${String(event.deployment?.sha ?? '').slice(0, 7)}\` is healthy.`);
    return summary(lines);
  }
  for (const r of first.at(-1) ?? []) log(`${r.ok ? 'ok' : 'FAIL'} ${r.url}: ${r.detail}`);

  if (!vercel || !dep || !cfg.deploy.rollback) {
    log(vercel ? 'rollback is switched off (deploy.rollback)' : 'no VERCEL_TOKEN secret: cannot roll back');
    await openIncident(gh, name, 'Production is failing after a release', lines);
    summary(lines);
    process.exit(1);
  }

  const prev = pickPrevious(await vercel.productionList(dep.projectId), dep);
  if (!prev) {
    log('no earlier ready production deployment to roll back to');
    await openIncident(gh, name, 'Production is failing after a release (nothing to roll back to)', lines);
    summary(lines);
    process.exit(1);
  }
  log(`rolling back to ${prev.uid}`);
  await vercel.rollback(dep.projectId, prev.uid, `deploy guard: ${v.failing.join(', ')} failing after release`);
  await sleep(settleSec * 1000);
  const after = verdict(await probeRounds(pc.probes, rounds, gapSec * 1000));
  if (after.healthy) {
    log('healthy again on the previous deployment: the release was the cause. Production stays on the previous deployment; the next release goes live and is checked the same way.');
    await openIncident(gh, name, 'Release rolled back automatically', lines);
  } else {
    log('still failing on the previous deployment: the outage is not caused by the release. Promoting the release back.');
    await vercel.promote(dep.projectId, dep.id).catch((e) => log(`promote back failed: ${e.message}`));
    await openIncident(gh, name, 'Production outage not caused by a release', lines);
  }
  summary(lines);
  process.exit(1);
}

function summary(/** @type {string[]} */ lines) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Deploy guard\n\n${lines.join('\n')}\n`);
}

const LABEL = 'maint:deploy-guard';

async function openIncident(/** @type {GitHub} */ gh, /** @type {string} */ project, /** @type {string} */ title, /** @type {string[]} */ lines) {
  await gh.ensureLabels([{ name: LABEL, color: 'b60205', description: 'Opened by the deploy guard' }]);
  const runUrl = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  const body = `${lines.join('\n')}\n\n[Guard run](${runUrl})\n\n<!-- deploy-guard:${project} -->`;
  const open = (await gh.list(`/issues?labels=${encodeURIComponent(LABEL)}&state=open`, 50)).find((i) => !i.pull_request && String(i.body ?? '').includes(`<!-- deploy-guard:${project} -->`));
  if (open) await gh.comment(open.number, `**${title}**\n\n${body}`);
  else await gh.createIssue({ title: `[deploy guard] ${project}: ${title}`, body, labels: [LABEL] });
}

async function closeIncident(/** @type {GitHub} */ gh, /** @type {string} */ project, /** @type {string} */ note) {
  const open = (await gh.list(`/issues?labels=${encodeURIComponent(LABEL)}&state=open`, 50).catch(() => [])).filter((i) => !i.pull_request && String(i.body ?? '').includes(`<!-- deploy-guard:${project} -->`));
  for (const i of open) { await gh.comment(i.number, note); await gh.updateIssue(i.number, { state: 'closed', state_reason: 'completed' }); }
}

if (process.argv[1]?.endsWith('deploy-guard.mjs')) main().catch((e) => { console.error(e); process.exit(1); });
