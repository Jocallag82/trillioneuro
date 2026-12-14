#!/usr/bin/env node
// @ts-check
/**
 * First job of maint-fix.yml. Decides whether a fix may start, and writes the
 * task for the next job to .maint/task.json. It never changes code.
 *
 * Starts only when:
 *   - the trigger is a dispatch (only people with write access, or the
 *     triage job, can dispatch), or a maintainer added `maint:approved`;
 *   - the issue is a maintenance issue whose policy allows this task;
 *   - `approval` issues carry `maint:approved`;
 *   - the open-PR and weekly-run caps leave room (approvals skip the weekly cap).
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadConfig } from './config.mjs';
import { decide } from './policy.mjs';
import { GitHub } from './github.mjs';
import { parseMarker } from './triage.mjs';

const TASKS = ['issue', 'audit', 'lint', 'docs', 'tests'];

function out(/** @type {Record<string,string>} */ o) {
  const f = process.env.GITHUB_OUTPUT;
  for (const [k, v] of Object.entries(o)) { console.log(`${k}=${v}`); if (f) appendFileSync(f, `${k}=${v.replace(/\n/g, ' ')}\n`); }
}

async function main() {
  const cfg = loadConfig();
  const gh = new GitHub();
  const event = JSON.parse(readFileSync(String(process.env.GITHUB_EVENT_PATH), 'utf8'));
  const name = process.env.GITHUB_EVENT_NAME;
  let task = '', issueNo = 0, viaApproval = false;

  if (name === 'workflow_dispatch') {
    task = String(event.inputs?.task ?? 'issue');
    issueNo = Number(event.inputs?.issue || 0);
  } else if (name === 'issues' && event.action === 'labeled' && event.label?.name === 'maint:approved') {
    const perm = await gh.permissionOf(event.sender.login);
    if (!['admin', 'maintain', 'write'].includes(perm)) return stop(`${event.sender.login} has ${perm} access; approval needs write access`);
    task = 'issue';
    issueNo = event.issue.number;
    viaApproval = true;
  } else return stop(`not a maintenance trigger (${name}/${event.action ?? ''})`);

  if (!TASKS.includes(task)) return stop(`unknown task ${task}`);
  /** @type {Record<string, unknown>} */
  const spec = { task, issue: issueNo || null, title: '', body: '', rule: null, action: null };

  if (issueNo) {
    const issue = await gh.call('GET', `/issues/${issueNo}`);
    const labels = issue.labels.map((/** @type {any} */ l) => l.name);
    const marker = parseMarker(issue.body);
    if (!labels.includes('maint:auto') || !marker) return stop(`#${issueNo} is not a maintenance issue`);
    if (issue.state !== 'open') return stop(`#${issueNo} is closed`);
    const d = decide({ rule: marker.rule, category: '', severity: '' });
    if (d.action === 'track' || d.action === 'forbidden') return stop(`policy for ${marker.rule} is ${d.action}: no automated change`);
    if (d.action === 'approval' && !labels.includes('maint:approved')) return stop(`${marker.rule} needs maint:approved first`);
    if (task === 'issue' && d.action === 'auto') task = marker.rule.startsWith('dep.vulnerable') ? 'audit' : 'lint';
    if (task === 'issue' && !cfg.ai.enabled) return stop('ai.enabled is false in .maintenance.json');
    Object.assign(spec, { task, title: issue.title, body: String(issue.body ?? '').replace(/<!--[\s\S]*?-->/g, '').slice(0, 20_000), rule: marker.rule, action: d.action, sensitive: d.sensitive, url: issue.html_url });
  } else if (task === 'issue') return stop('task "issue" needs an issue number');

  if ((task === 'docs' || task === 'tests') && !cfg.ai.enabled) return stop('ai.enabled is false');

  const pulls = await gh.openPulls();
  const open = pulls.filter((p) => p.labels.some((/** @type {any} */ l) => l.name === 'maint:pr'));
  if (issueNo && open.some((p) => String(p.body ?? '').includes(`maint:issue=${issueNo}`))) return stop(`#${issueNo} already has an open maintenance PR`);
  if (open.length >= cfg.ai.maxOpenPrs) return stop(`${open.length} maintenance PRs are already waiting for review (cap ${cfg.ai.maxOpenPrs})`);
  if (!viaApproval) {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const runs = (await gh.runsSince('maint-fix.yml', since)).filter((/** @type {any} */ r) => r.conclusion !== 'skipped');
    if (runs.length > cfg.ai.maxRunsPerWeek) return stop(`weekly run cap reached (${cfg.ai.maxRunsPerWeek})`);
  }

  mkdirSync('.maint', { recursive: true });
  writeFileSync('.maint/task.json', JSON.stringify(spec, null, 2));
  out({ proceed: 'true', task, issue: String(issueNo || ''), uses_ai: String(task === 'issue' || task === 'docs' || task === 'tests') });

  async function stop(/** @type {string} */ why) {
    console.log(`Not starting: ${why}`);
    out({ proceed: 'false', task, issue: String(issueNo || ''), uses_ai: 'false' });
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Not starting: ${why}\n`);
    if (issueNo && name === 'issues') await gh.comment(issueNo, `Maintenance automation did not start: ${why}.`).catch(() => {});
    if (issueNo) await gh.call('DELETE', `/issues/${issueNo}/labels/${encodeURIComponent('maint:in-progress')}`).catch(() => {});
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
