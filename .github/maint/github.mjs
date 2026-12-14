// @ts-check
/**
 * Minimal GitHub REST client for the maintenance workflows. Runs inside
 * GitHub Actions with the job's own GITHUB_TOKEN, so every call is limited to
 * this repository and to the permissions the job declares.
 */

export function repoFromEnv() {
  const full = process.env.GITHUB_REPOSITORY;
  if (!full || !full.includes('/')) throw new Error('GITHUB_REPOSITORY is not set');
  return full;
}

export class GitHub {
  /** @param {{ token?: string, repo?: string, api?: string, fetchImpl?: typeof fetch }} [o] */
  constructor(o = {}) {
    this.token = o.token ?? process.env.GITHUB_TOKEN ?? '';
    this.repo = o.repo ?? repoFromEnv();
    this.api = (o.api ?? process.env.GITHUB_API_URL ?? 'https://api.github.com').replace(/\/$/, '');
    this.fetch = o.fetchImpl ?? fetch;
  }

  /**
   * @param {string} method
   * @param {string} path  starting with /, relative to /repos/{repo} unless it starts with //
   * @param {unknown} [body]
   */
  async call(method, path, body) {
    const url = path.startsWith('//') ? `${this.api}${path.slice(1)}` : `${this.api}/repos/${this.repo}${path}`;
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetch(url, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'portfolio-maint',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if ((res.status === 429 || res.status >= 502) && attempt < 2) { await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt)); continue; }
      if (res.status === 204) return null;
      const text = await res.text();
      if (!res.ok) {
        const err = new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`);
        /** @type {any} */ (err).status = res.status;
        throw err;
      }
      return text ? JSON.parse(text) : null;
    }
  }

  /** All pages of a list endpoint (per_page=100, at most `max` items). */
  async list(/** @type {string} */ path, max = 1000) {
    const out = [];
    for (let page = 1; out.length < max; page++) {
      const sep = path.includes('?') ? '&' : '?';
      const batch = await this.call('GET', `${path}${sep}per_page=100&page=${page}`);
      const items = Array.isArray(batch) ? batch : (batch?.workflow_runs ?? batch?.items ?? []);
      out.push(...items);
      if (items.length < 100) break;
    }
    return out.slice(0, max);
  }

  /** Issues (not PRs) carrying a label, open and closed. */
  async maintIssues(label = 'maint:auto') {
    const all = await this.list(`/issues?labels=${encodeURIComponent(label)}&state=all&sort=updated`, 500);
    return all.filter((i) => !i.pull_request);
  }

  async ensureLabels(/** @type {{name:string,color:string,description:string}[]} */ labels) {
    const have = new Set((await this.list('/labels', 500)).map((l) => String(l.name).toLowerCase()));
    for (const l of labels) {
      if (have.has(l.name.toLowerCase())) continue;
      try { await this.call('POST', '/labels', l); } catch (e) { if (/** @type {any} */ (e).status !== 422) throw e; }
    }
  }

  createIssue(/** @type {{title:string,body:string,labels:string[]}} */ i) { return this.call('POST', '/issues', i); }
  updateIssue(/** @type {number} */ n, /** @type {Record<string,unknown>} */ patch) { return this.call('PATCH', `/issues/${n}`, patch); }
  comment(/** @type {number} */ n, /** @type {string} */ body) { return this.call('POST', `/issues/${n}/comments`, { body }); }
  addLabels(/** @type {number} */ n, /** @type {string[]} */ labels) { return this.call('POST', `/issues/${n}/labels`, { labels }); }

  /** Creates or edits the one comment on an issue/PR that contains `marker`. */
  async upsertComment(/** @type {number} */ n, /** @type {string} */ marker, /** @type {string} */ body) {
    const comments = await this.list(`/issues/${n}/comments`, 300);
    const mine = comments.find((c) => typeof c.body === 'string' && c.body.includes(marker));
    if (mine) return this.call('PATCH', `/issues/comments/${mine.id}`, { body });
    return this.comment(n, body);
  }

  openPulls() { return this.list('/pulls?state=open', 300); }

  dispatch(/** @type {string} */ workflow, /** @type {string} */ ref, /** @type {Record<string,string>} */ inputs) {
    return this.call('POST', `/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, { ref, inputs });
  }

  /** Runs of a workflow created after `since` (ISO). */
  async runsSince(/** @type {string} */ workflow, /** @type {string} */ since) {
    const r = await this.call('GET', `/actions/workflows/${encodeURIComponent(workflow)}/runs?per_page=100&created=${encodeURIComponent('>=' + since)}`);
    return r?.workflow_runs ?? [];
  }

  /** The caller's permission on this repo: admin | maintain | write | triage | read | none. */
  async permissionOf(/** @type {string} */ user) {
    try {
      const r = await this.call('GET', `/collaborators/${encodeURIComponent(user)}/permission`);
      return String(r?.role_name ?? r?.permission ?? 'none');
    } catch (e) {
      if (/** @type {any} */ (e).status === 404) return 'none';
      throw e;
    }
  }
}

export const LABELS = [
  { name: 'maint:auto', color: '5319e7', description: 'Opened by the maintenance system' },
  { name: 'maint:auto-fix', color: '0e8a16', description: 'A tool prepares the fix (lint, audit, Dependabot)' },
  { name: 'maint:ai', color: '1d76db', description: 'Claude Code proposes a fix for review' },
  { name: 'maint:approval', color: 'd93f0b', description: 'Claude may start only after maint:approved' },
  { name: 'maint:track', color: 'c5def5', description: 'For a person; no code automation' },
  { name: 'maint:forbidden', color: 'b60205', description: 'Automation never changes this (DNS, billing, infra, data)' },
  { name: 'maint:approved', color: '0e8a16', description: 'A maintainer approved automated work on this issue' },
  { name: 'maint:pr', color: '1d76db', description: 'Pull request prepared by the maintenance system' },
  { name: 'needs-approval', color: 'd93f0b', description: 'Waiting for a maintainer to add maint:approved' },
  { name: 'security-review-required', color: 'b60205', description: 'Touches security-sensitive code or dependencies' },
  { name: 'architecture-review', color: 'fbca04', description: 'Large or structural change' },
  { name: 'maint:report', color: 'ededed', description: 'Maintenance status report (updated daily)' },
  { name: 'maint:in-progress', color: 'bfd4f2', description: 'A maintenance run is working on this' },
  { name: 'maint:no-fix', color: 'ededed', description: 'Automation could not fix this; remove to retry' },
  { name: 'checks-failed', color: 'e99695', description: 'Automated checks failed on this PR' },
  { name: 'sev:critical', color: 'b60205', description: 'Severity' },
  { name: 'sev:high', color: 'd93f0b', description: 'Severity' },
  { name: 'sev:medium', color: 'fbca04', description: 'Severity' },
  { name: 'sev:low', color: 'c2e0c6', description: 'Severity' },
  { name: 'sev:info', color: 'ededed', description: 'Severity' },
];
