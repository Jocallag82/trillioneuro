// Public-safe site constants and helpers (no secrets). Used for canonical URLs and metadata.
export const BRAND = 'Planwatch.ie';
export const BRAND_SHORT = 'Planwatch';
export const TAGLINE = 'New Irish planning applications, in your inbox every morning.';

export function siteUrl(): string {
  return (process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3300')).replace(/\/$/, '');
}

/** Search engines may index only the real production domain, and only when explicitly allowed. */
export const PUBLIC_INDEXING = () => (process.env.APP_ENV || process.env.VERCEL_ENV) === 'production' && process.env.ALLOW_INDEXING === 'true';

export const SOURCE_ATTRIBUTION = 'Contains planning application data from the Department of Housing, Local Government and Heritage, licensed under CC BY 4.0.';
export const SOURCE_DATASET_URL = 'https://data.gov.ie/dataset/planning-application-points';
