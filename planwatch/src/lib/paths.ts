// URL builders shared by server and client code (pure, no secrets).

/** Must stay identical to the generated column applications.slug in migrations/001_init.sql. */
export function appSlug(appNumber: string): string {
  return appNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/g, '') || 'application';
}
export const appPath = (councilSlug: string, appNumber: string) => `/application/${councilSlug}/${appSlug(appNumber)}`;
export const councilPath = (councilSlug: string) => `/planning-applications/${councilSlug}`;
export const councilCategoryPath = (councilSlug: string, category: string) => `/planning-applications/${councilSlug}/${category}`;
export const categoryPath = (category: string) => `/planning-applications/category/${category}`;
