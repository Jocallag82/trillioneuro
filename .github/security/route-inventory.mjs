// Inventory of every server entry point (App Router route handlers, Vercel functions,
// server actions) with the security signals found in its source. Heuristic by design:
// it builds a review queue, it does not prove a route safe or unsafe.
//
// usage: node route-inventory.mjs <repoDir> [--json out.json]
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const repo = process.argv[2];
const outIdx = process.argv.indexOf('--json');
const SKIP = /node_modules|\.next|\/vendor\/|_graveyard|backup-routes|\/\.git\//;

function walk(dir, acc = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (SKIP.test(p)) continue;
    const s = statSync(p);
    if (s.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

const S = {
  // Identity: a session, a user token, an admin/cron secret or a signed link.
  auth: /isAuthorized\w*\(|isCron\w*\(|getSession\w*\(|get\w*Session\w*\(|getUser\(|getAuthedUser\w*\(|requireUser|require(Owner|Admin|Pro|Subscriber|ReadAccess|WriteAccess|Staff)\w*\(|verifySession|validate\w*Session|verifyIdToken|isAdmin\(|isFiiAdmin|getCurrentEmployer|getParentId|ensureMember|verifyPassword|checkSigned|verifySignedToken|\bauth\(\)|getServerSession|withSession|CRON_SECRET|ADMIN_(SECRET|TOKEN|KEY)|x-api-key|['"]authorization['"]|headers\(\)\.get\(['"]authorization|isOwnSite|isAuthorizedOwner/,
  cron: /isAuthorizedCron|isAuthorizedCronCaller|isCronAuthorised|CRON_SECRET/,
  rate: /checkRateLimit|rateLimit|ratelimit|RateLimit|limiter|throttle|rate_limit|_rate_limits?|tooMany|status:\s*429/,
  captcha: /verifyTurnstile|turnstile|recaptcha|hcaptcha/i,
  validation: /z\.object|z\.string|\.safeParse\(|Schema\.parse\(|validate[A-Z]\w*\(|isValid\w*\(|isIsoDate|isPlanId|sanitize\w*\(/,
  webhookSig: /constructEvent(Async)?\(|verifyStripeWebhook|verifySignature|svix|new Webhook\(|createHmac|timingSafeEqual|stripe-signature|x-hub-signature|x-twilio-signature|validateRequest\(/,
  privileged: /getServiceClient|SERVICE_ROLE|service_role|firebase-admin|adminDb|createAdminClient|getAdmin\w*\(|getRoboSupabase|SUPABASE_SECRET/,
  writes: /\.(insert|update|upsert|delete)\(|\.rpc\(|\.set\(|\.add\(|\.create\(|sendEmail|resend\.emails|transporter\.sendMail|stripe\.\w+\.(create|update)/,
  readsBody: /request\.json\(|req\.json\(|\.formData\(|request\.text\(|req\.text\(/,
  userUrlFetch: /fetch\(\s*(url|target|href|src|link|u|body\.\w+|params\.\w+|searchParams\.get)/,
  rawSql: /\$queryRawUnsafe|\$executeRawUnsafe|sql\.unsafe|\.query\(\s*`[^`]*\$\{/,
  pgrstInterp: /\.(or|filter|textSearch)\(\s*`[^`]*\$\{/,
  logsSensitive: /console\.(log|info|warn|error)\([^)]*\b(password|token|secret|authorization|cookie|body|email|phone|card)\b/i,
  upload: /\.formData\(|multipart|\.upload\(|createSignedUploadUrl|put\(\s*[^,]+,\s*file/i,
};

const entries = [];
const files = walk(repo);
for (const f of files) {
  const rel = relative(repo, f);
  const isRoute = /(^|\/)route\.(ts|js|mjs)$/.test(rel);
  const isVercelFn = /^api\/[^/]+\.(mjs|js|ts)$/.test(rel) && !/\/_/.test(rel);
  if (!isRoute && !isVercelFn && !/\.(ts|tsx|js|mjs)$/.test(rel)) continue;
  const src = readFileSync(f, 'utf8');
  const isAction = /^\s*['"]use server['"]/m.test(src.slice(0, 400));
  if (!isRoute && !isVercelFn && !isAction) continue;
  const methods = isRoute
    ? [...new Set([...src.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)].map((m) => m[1]))]
    : isAction ? [...src.matchAll(/export\s+(?:async\s+function|const)\s+(\w+)/g)].map((m) => `action:${m[1]}`) : ['handler'];
  const sig = Object.fromEntries(Object.entries(S).map(([k, re]) => [k, re.test(src)]));
  const path = isRoute ? '/' + rel.replace(/(^|\/)(app|src\/app)\//, '').replace(/\/route\.(ts|js|mjs)$/, '').replace(/\([^)]+\)\//g, '') : rel;
  const mutating = methods.some((m) => /POST|PUT|PATCH|DELETE|action:|handler/.test(m));
  const flags = [];
  if (/\/cron\//.test(path) && !sig.cron) flags.push('cron-without-cron-auth');
  if (/webhook/i.test(path) && !sig.webhookSig) flags.push('webhook-without-signature');
  if (sig.privileged && sig.writes && !sig.auth && !sig.webhookSig && !/\/cron\//.test(path)) flags.push('privileged-write-no-identity');
  if (sig.privileged && !sig.auth && methods.includes('GET') && !/\/cron\//.test(path)) flags.push('privileged-read-no-identity');
  if (mutating && !sig.auth && !sig.webhookSig && !sig.rate && !sig.captcha) flags.push('public-mutation-no-ratelimit');
  if (mutating && sig.readsBody && !sig.validation) flags.push('body-without-schema');
  if (sig.userUrlFetch) flags.push('fetch-user-url(ssrf-review)');
  if (sig.rawSql) flags.push('raw-sql');
  if (sig.pgrstInterp) flags.push('postgrest-filter-interpolation');
  if (sig.logsSensitive) flags.push('logs-sensitive-field');
  if (sig.upload) flags.push('upload');
  entries.push({ file: rel, kind: isRoute ? 'route' : isAction ? 'server-action' : 'vercel-fn', path, methods, ...sig, flags });
}

const summary = {};
for (const e of entries) for (const fl of e.flags) summary[fl] = (summary[fl] ?? 0) + 1;
console.log(JSON.stringify({ repo, entries: entries.length, routes: entries.filter((e) => e.kind === 'route').length, actions: entries.filter((e) => e.kind === 'server-action').length, flags: summary }));
if (outIdx > 0) writeFileSync(process.argv[outIdx + 1], JSON.stringify(entries, null, 1));
