import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { BRAND, siteUrl, PUBLIC_INDEXING } from '@/lib/site';
import './globals.css';

const figtree = localFont({ src: '../fonts/figtree.woff2', variable: '--font-figtree', weight: '300 900', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${BRAND} — Planning application alerts for Ireland`, template: `%s · ${BRAND}` },
  description: 'Every new planning application in Ireland, searchable and delivered to your inbox. Alerts by county, type of development, keyword or distance. Free plan available.',
  applicationName: BRAND,
  openGraph: { type: 'website', locale: 'en_IE', siteName: BRAND },
  icons: { icon: '/icon.svg' },
  robots: PUBLIC_INDEXING() ? undefined : { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#12355b', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IE" className={figtree.variable}>
      <head>
        {/* Vercel Web Analytics: cookie-free page-view counts. Same-origin, so the CSP's 'self' covers it. */}
        <script defer src="/_vercel/insights/script.js" />
      </head>
      <body className="min-h-screen antialiased">
        <a href="#main" className="skip-link">Skip to content</a>
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
