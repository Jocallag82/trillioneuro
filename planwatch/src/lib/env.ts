import 'server-only';

// Server-only configuration. Nothing here is ever sent to the browser.
function opt(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export const env = {
  get databaseUrl() {
    const v = opt('DATABASE_URL');
    if (!v) throw new Error('DATABASE_URL is not configured');
    return v;
  },
  /** production | preview | development | test */
  appEnv: (opt('APP_ENV') ?? (process.env.VERCEL_ENV || process.env.NODE_ENV || 'development')) as string,
  appUrl: (opt('APP_URL') ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3300')).replace(/\/$/, ''),
  get secret() {
    const v = opt('APP_SECRET');
    if (!v) {
      if ((process.env.VERCEL_ENV || process.env.NODE_ENV) === 'production') throw new Error('APP_SECRET is not configured');
      return 'dev-only-secret-not-for-production';
    }
    return v;
  },
  stripeSecretKey: opt('STRIPE_SECRET_KEY'),
  stripeWebhookSecret: opt('STRIPE_WEBHOOK_SECRET'),
  stripeAutomaticTax: opt('STRIPE_AUTOMATIC_TAX') === 'true',
  /** Second gate: live keys are refused unless this is explicitly "true". */
  allowLivePayments: opt('ALLOW_LIVE_PAYMENTS') === 'true',
  resendApiKey: opt('RESEND_API_KEY'),
  emailFrom: opt('EMAIL_FROM') ?? 'Planwatch.ie <alerts@planwatch.ie>',
  cronSecret: opt('CRON_SECRET'),
  supportEmail: opt('SUPPORT_EMAIL') ?? 'hello@planwatch.ie',
  /** Where operational and privacy alerts go (a monitored inbox). Defaults to SUPPORT_EMAIL. */
  alertEmail: opt('ADMIN_ALERT_EMAIL') ?? opt('SUPPORT_EMAIL') ?? 'hello@planwatch.ie',
  /** National dataset endpoint (ArcGIS FeatureServer layer). Overridable for tests. */
  sourceUrl: opt('PLANNING_SOURCE_URL') ?? 'https://services.arcgis.com/NzlPQPKn5QF9v2US/arcgis/rest/services/IrishPlanningApplications/FeatureServer/0',
  /** Council feeds that supplement the national dataset: "dublin-city" (default) or "none". */
  councilFeeds: new Set((opt('COUNCIL_FEEDS') ?? 'dublin-city').split(',').map((s) => s.trim()).filter((s) => s && s !== 'none')),
  /** Dublin City Council's weekly-lists page. Overridable for tests. */
  dccListsUrl: opt('DCC_LISTS_URL'),
};

export const isProduction = () => env.appEnv === 'production';

export function paymentsStatus(): { enabled: boolean; mode: 'test' | 'live' | 'off'; reason?: string } {
  const key = env.stripeSecretKey;
  if (!key || !env.stripeWebhookSecret) return { enabled: false, mode: 'off', reason: 'Payments are not configured yet.' };
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) {
    if (!env.allowLivePayments) return { enabled: false, mode: 'off', reason: 'Live payments are disabled until ALLOW_LIVE_PAYMENTS=true.' };
    return { enabled: true, mode: 'live' };
  }
  return { enabled: true, mode: 'test' };
}
