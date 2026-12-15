// @ts-check
/**
 * Maintenance policy: what automation may do about each kind of issue.
 *
 * One source of truth, used by the Portfolio Intelligence dashboard and by the
 * GitHub Actions kit installed in every repository (.github/maint/). Plain
 * JavaScript with no dependencies, so a workflow can run it with bare Node.
 *
 * Actions, from most to least automated:
 *   auto      a deterministic tool prepares the PR (eslint --fix, npm audit fix, Dependabot)
 *   ai        Claude Code proposes a fix on a branch and opens a PR for review
 *   approval  security-sensitive or architectural: Claude starts only after a
 *             human adds the label `maint:approved` to the issue
 *   track     an issue for a person; no code automation applies
 *   forbidden automation must never change this (DNS, domains, certificates,
 *             billing, hosting settings, databases); the issue says so
 *
 * Merging (kit 1.1): Dependabot patch/minor updates and the deterministic
 * tools' PRs (`auto`: npm audit fix, eslint --fix) merge by themselves once
 * every check passed (automerge.mjs); merging deploys and the deploy guard
 * rolls a bad release back. Claude's PRs (`ai`, `approval`), majors, payment
 * SDKs and commercial code always wait for human review.
 */

export const KIT_VERSION = '1.1.0';

/** @typedef {'auto'|'ai'|'approval'|'track'|'forbidden'} Action */
/** @typedef {'critical'|'high'|'medium'|'low'|'info'} Severity */

export const ACTIONS = /** @type {const} */ (['auto', 'ai', 'approval', 'track', 'forbidden']);
export const SEVERITIES = /** @type {const} */ (['critical', 'high', 'medium', 'low', 'info']);

/**
 * Rules in order; the first pattern that matches a finding's rule wins.
 * A trailing `*` matches any suffix. Unknown rules fall through to `track`:
 * the safe default is a person looking at it.
 * @type {{ match: string, action: Action, why: string, sensitive?: boolean }[]}
 */
export const RULES = [
  // Never automated: infrastructure, money and data stores.
  { match: 'dns.*', action: 'forbidden', why: 'DNS is changed by a person in the DNS provider.' },
  { match: 'domain.*', action: 'forbidden', why: 'Domain registration and attachment are hosting settings.' },
  { match: 'tls.*', action: 'forbidden', why: 'Certificates are issued by the host for its domains; fix the domain or DNS by hand.' },
  { match: 'redirect.no-https', action: 'forbidden', why: 'HTTPS redirects are a domain setting in Vercel.' },
  { match: 'availability.alias-broken', action: 'forbidden', why: 'Domain aliases are hosting configuration.' },
  { match: 'cost.*', action: 'forbidden', why: 'Billing and plan decisions belong to the owner.' },
  { match: 'infra.idle-project', action: 'forbidden', why: 'Removing or pausing hosting projects is an infrastructure change.' },
  { match: 'deploy.previews', action: 'forbidden', why: 'Preview settings are hosting configuration.' },
  { match: 'dq.*', action: 'track', why: 'Published data is never replaced automatically; the data owner verifies the source.' },

  // Security-sensitive: Claude may propose only after approval.
  { match: 'headers.*', action: 'approval', why: 'Security headers and CSP can break pages or weaken protection.', sensitive: true },
  { match: 'seo.noindex', action: 'approval', why: 'noindex may be deliberate; a person confirms before it changes.' },
  { match: 'robots.blocks-all', action: 'approval', why: 'Blocking crawlers may be deliberate; a person confirms first.' },
  { match: 'db.*', action: 'approval', why: 'Database errors can only be fixed in code here; schema and data changes are never automated.', sensitive: true },
  { match: 'api.*', action: 'approval', why: 'A failing API may be an outage; a person triages before code changes.', sensitive: true },
  { match: 'dep.vulnerable-major', action: 'approval', why: 'The only fix is a major upgrade.', sensitive: true },

  // Deterministic tools.
  { match: 'dep.vulnerable', action: 'auto', why: 'npm audit fix applies semver-compatible patches only.', sensitive: true },
  { match: 'dep.vulnerable-dev', action: 'auto', why: 'npm audit fix on build tooling; nothing ships.' },
  { match: 'ci.lint-errors', action: 'auto', why: 'eslint --fix applies the rules\' own fixers; the rest goes to Claude.' },
  { match: 'dep.outdated', action: 'track', why: 'Dependabot opens grouped minor and patch updates every week.' },

  // Architectural: approval first.
  { match: 'dep.*-major-behind', action: 'approval', why: 'Major upgrades change APIs; a person schedules them.' },
  { match: 'dep.majors-behind', action: 'approval', why: 'Major upgrades change APIs; a person schedules them.' },
  { match: 'node.*', action: 'approval', why: 'Changing the Node runtime affects every build and the hosting setting.' },
  { match: 'infra.node-eol*', action: 'approval', why: 'Changing the Node runtime affects every build and the hosting setting.' },
  { match: 'config.*', action: 'approval', why: 'Toolchain alignment across apps is an architectural change.' },
  { match: 'dup.*', action: 'approval', why: 'Extracting shared code changes package boundaries.' },
  { match: 'perf.*', action: 'approval', why: 'Caching and rendering changes affect hosting cost and freshness.' },

  // Claude proposes, a person reviews.
  { match: 'ci.*', action: 'ai', why: 'A failing check on the default branch has a code cause.' },
  { match: 'deploy.production-failing', action: 'ai', why: 'The production build fails; the build log points at the code.' },
  { match: 'links.*', action: 'ai', why: 'Broken links are fixed in page source.' },
  { match: 'sitemap.*', action: 'ai', why: 'Sitemaps are generated from code.' },
  { match: 'seo.duplicate-host', action: 'track', why: 'Usually a domain redirect setting, sometimes code; a person decides.' },
  { match: 'seo.*', action: 'ai', why: 'Metadata is set in page code.' },
  { match: 'robots.*', action: 'ai', why: 'robots.txt is generated from code.' },
  { match: 'js.errors', action: 'ai', why: 'Client errors have a code cause.' },
  { match: 'quality.*', action: 'ai', why: 'Adding tests changes no behaviour.' },
  { match: 'docs.*', action: 'ai', why: 'Documentation only.' },

  // People.
  { match: 'availability.*', action: 'track', why: 'An outage is an incident: a person responds first.' },
  { match: 'deploy.*', action: 'track', why: 'Build trends need a person to read them.' },
  { match: 'redirect.*', action: 'track', why: 'Redirects may be domain settings or code.' },
  { match: 'repo.*', action: 'track', why: 'Repository ownership is a business decision.' },
  { match: 'maint.*', action: 'track', why: 'Maintenance system housekeeping.' },
];

/** @param {string} pattern @param {string} rule */
function ruleMatches(pattern, rule) {
  if (pattern === rule) return true;
  if (!pattern.includes('*')) return false;
  const re = new RegExp('^' + pattern.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return re.test(rule);
}

/**
 * @param {{ rule: string, category?: string, severity?: string }} f
 * @returns {{ action: Action, why: string, sensitive: boolean, labels: string[] }}
 */
export function decide(f) {
  const hit = RULES.find((r) => ruleMatches(r.match, f.rule));
  const action = hit?.action ?? 'track';
  const sensitive = !!hit?.sensitive || f.category === 'security';
  const labels = ['maint:auto', action === 'auto' ? 'maint:auto-fix' : `maint:${action}`];
  if (f.severity && SEVERITIES.includes(/** @type {Severity} */ (f.severity))) labels.push(`sev:${f.severity}`);
  if (sensitive) labels.push('security-review-required');
  if (action === 'approval') labels.push('needs-approval');
  return { action, why: hit?.why ?? 'No automation rule covers this yet; a person decides.', sensitive, labels };
}

/** True when `sev` is at least as severe as `min`. */
export function atLeast(/** @type {string} */ sev, /** @type {string} */ min) {
  const i = SEVERITIES.indexOf(/** @type {Severity} */ (sev));
  const j = SEVERITIES.indexOf(/** @type {Severity} */ (min));
  return i >= 0 && j >= 0 && i <= j;
}
