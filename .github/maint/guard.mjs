// @ts-check
/**
 * Change guard: checks a proposed change before it can become a pull request.
 *
 *   blocked        the change touches something automation must never edit
 *                  (migrations, SQL, env files, hosting config, workflows,
 *                  security rules). No PR is opened; the issue gets a comment.
 *   sensitive      auth, payments, proxy, headers, admin, dependencies: the
 *                  PR opens as a draft labelled `security-review-required`.
 *   architectural  large or structural: draft, labelled `architecture-review`.
 *
 * Repositories add their own patterns in .maintenance.json (`guard`).
 */

/** Never edited by automation. */
export const FORBIDDEN = [
  '**/migrations/**', '**/*.sql', 'supabase/**', 'prisma/schema.prisma', '**/prisma/schema.prisma',
  '**/.env', '**/.env.*', '!**/.env.example',
  'vercel.json', '**/vercel.json', '.vercel/**', '**/vercel-ignore-build', 'CNAME', '**/wrangler.toml', '**/netlify.toml',
  '.github/workflows/**', '.github/maint/**', '.github/dependabot.yml', '.github/security/**', '.maintenance.json',
  'firestore.rules', '**/firestore.rules', 'storage.rules', 'database.rules.json', 'firebase.json', '.firebaserc',
  '**/*.pem', '**/*.key', '**/*.p12', '**/id_rsa*',
];

/** Allowed, but a person must review with security in mind. */
export const SENSITIVE = [
  'proxy.ts', 'middleware.ts', '**/proxy.ts', '**/middleware.ts', 'instrumentation*.ts',
  'next.config.*', '**/next.config.*',
  '**/auth/**', '**/*auth*.ts', '**/*auth*.tsx', '**/session*', '**/admin/**', '**/security/**', '**/*secret*', '**/*token*',
  '**/stripe*', '**/stripe/**', '**/paddle*', '**/payment*', '**/checkout/**', '**/billing/**', '**/webhook*', '**/webhooks/**',
  '**/supabase*', '**/firebase*', '**/rls*', '**/api/cron/**',
  'package.json', '**/package.json', 'package-lock.json', '**/package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', '.npmrc',
];

export const LIMITS = { files: 15, lines: 600 };

/** Minimal glob: `**` any depth, `*` within a segment, `?` one char. */
export function globToRegExp(/** @type {string} */ glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`, 'i');
}

/** @param {string} path @param {string[]} patterns */
export function matchesAny(path, patterns) {
  let hit = false;
  for (const p of patterns) {
    if (p.startsWith('!')) { if (globToRegExp(p.slice(1)).test(path)) hit = false; }
    else if (globToRegExp(p).test(path)) hit = true;
  }
  return hit;
}

/**
 * @typedef {{ path: string, added: number, removed: number, status?: string }} Change
 * @typedef {{ forbidden?: string[], sensitive?: string[], allowForbidden?: string[], maxFiles?: number, maxLines?: number }} GuardConfig
 * @param {Change[]} changes
 * @param {{ task: string, config?: GuardConfig }} opts  task: issue | deps | lint | docs | tests
 */
export function checkChanges(changes, { task, config = {} }) {
  const forbidden = [...FORBIDDEN, ...(config.forbidden ?? [])];
  const sensitive = [...SENSITIVE, ...(config.sensitive ?? [])];
  const depFiles = ['package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'];
  /** @type {string[]} */ const blocked = [];
  /** @type {string[]} */ const flagged = [];
  /** @type {string[]} */ const reasons = [];

  for (const c of changes) {
    const base = c.path.split('/').pop() ?? c.path;
    if (matchesAny(c.path, forbidden) && !matchesAny(c.path, config.allowForbidden ?? [])) { blocked.push(c.path); continue; }
    // A dependency task may touch manifests; it still gets a security review label below.
    if (matchesAny(c.path, sensitive)) flagged.push(c.path);
    if (task === 'lint' && depFiles.includes(base)) blocked.push(c.path);
    if ((task === 'docs') && !/\.(md|mdx|txt)$/i.test(c.path)) blocked.push(c.path);
    if ((task === 'tests') && !/(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[cm]?[jt]sx?$/i.test(c.path)) blocked.push(c.path);
  }

  const files = changes.length;
  const lines = changes.reduce((a, c) => a + c.added + c.removed, 0);
  const maxFiles = config.maxFiles ?? LIMITS.files;
  const maxLines = config.maxLines ?? LIMITS.lines;
  // Lint and dependency PRs are wide by nature; their size limit is set by the caller.
  const architectural = task !== 'lint' && task !== 'deps' && (files > maxFiles || lines > maxLines || changes.some((c) => c.status === 'A' && /(^|\/)(lib|packages|app)\/[^/]+\/?$/.test(c.path)));

  if (blocked.length) reasons.push(`Touches files automation may not change for a ${task} task: ${[...new Set(blocked)].slice(0, 10).join(', ')}`);
  if (flagged.length) reasons.push(`Security-sensitive files: ${flagged.slice(0, 10).join(', ')}`);
  if (architectural) reasons.push(`Large change (${files} files, ${lines} lines; limit ${maxFiles} files / ${maxLines} lines)`);
  if (!changes.length) reasons.push('No changes');

  return {
    ok: blocked.length === 0 && changes.length > 0,
    blocked: [...new Set(blocked)],
    sensitive: flagged,
    architectural,
    files,
    lines,
    reasons,
    labels: [...(flagged.length ? ['security-review-required'] : []), ...(architectural ? ['architecture-review'] : [])],
  };
}

/** Parses `git diff --numstat` plus `--name-status` output into changes. */
export function parseNumstat(/** @type {string} */ numstat, /** @type {string} */ nameStatus = '') {
  /** @type {Map<string,string>} */ const status = new Map();
  for (const line of nameStatus.split('\n')) {
    const parts = line.trim().split('\t');
    if (parts.length >= 2) status.set(parts[parts.length - 1], parts[0][0]);
  }
  return numstat.split('\n').filter((l) => l.trim()).map((l) => {
    const [a, r, ...p] = l.split('\t');
    const path = p.join('\t');
    return { path, added: a === '-' ? 0 : Number(a), removed: r === '-' ? 0 : Number(r), status: status.get(path) };
  });
}
