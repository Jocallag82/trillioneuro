// Public-safe site constants and helpers (no secrets). Used for canonical URLs and metadata.
export const BRAND = 'Planwatch.ie';
export const BRAND_SHORT = 'Planwatch';
export const TAGLINE = 'New Irish planning applications, in your inbox every morning.';

export function siteUrl(): string {
  return (process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3300')).replace(/\/$/, '');
}

/** Search engines may index only the real production domain, and only when explicitly allowed. */
export const PUBLIC_INDEXING = () => (process.env.APP_ENV || process.env.VERCEL_ENV) === 'production' && process.env.ALLOW_INDEXING === 'true';

export const SOURCE_ATTRIBUTION = 'Contains Irish Public Sector Data: planning application data from the Department of Housing, Local Government and Heritage and from Dublin City Council, licensed under CC BY 4.0.';
export const SOURCE_DATASET_URL = 'https://data.gov.ie/dataset/national-planning-applications';

/** Councils whose applications also come from their own published lists (src/lib/dcc-weekly.ts). Those
 *  rows carry no link to the planning file, so pages point people to the council's own search. */
export const COUNCIL_LISTS: Record<string, { name: string; pageUrl: string; searchUrl: string }> = {
  'dublin-city': {
    name: 'Dublin City Council’s weekly planning lists',
    pageUrl: 'https://www.dublincity.ie/planning-and-land-use/find-planning-application/weeks-planning-applications-and-decisions',
    searchUrl: 'https://www.dublincity.ie/planning-and-land-use/find-planning-application/view-or-search-planning-applications',
  },
};
export const councilLists = (slug: string) => (Object.hasOwn(COUNCIL_LISTS, slug) ? COUNCIL_LISTS[slug] : null);
