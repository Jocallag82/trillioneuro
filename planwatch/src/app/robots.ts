import type { MetadataRoute } from 'next';
import { PUBLIC_INDEXING, siteUrl } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  if (!PUBLIC_INDEXING()) return { rules: [{ userAgent: '*', disallow: '/' }] };
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/admin', '/api/', '/search', '/contact?', '/login', '/register', '/unsubscribe', '/verify-email', '/reset-password', '/forgot-password'] }],
    sitemap: `${siteUrl()}/sitemap-index.xml`,
  };
}
