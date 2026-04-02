import type { Metadata } from 'next';
import './globals.css';

const SITE_URL  = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3002';
const SITE_NAME = 'محاماة ذكية';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `المدونة القانونية | ${SITE_NAME}`, template: `%s | ${SITE_NAME}` },
  description: 'مقالات قانونية متخصصة في القانون المغربي: قضايا الأسرة، الكراء، الشغل، العقار والقضايا التجارية.',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  openGraph: {
    siteName: SITE_NAME,
    locale: 'ar_MA',
    type: 'website',
  },
  twitter: { card: 'summary_large_image', site: '@mohamatazakia' },
  alternates: {
    canonical: `${SITE_URL}/blog`,
    languages: { ar: '/blog', 'x-default': '/blog' },
    types: { 'application/rss+xml': `${SITE_URL}/blog/rss.xml` },
  },
  other: {
    'speakable': JSON.stringify({ '@context': 'https://schema.org', '@type': 'SpeakableSpecification', cssSelector: ['[data-speakable="true"]'] }),
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* RSS autodiscovery — يساعد Google و AI Overviews على اكتشاف المحتوى الجديد */}
        <link
          rel="alternate"
          type="application/rss+xml"
          title={`${SITE_NAME} — المدونة القانونية`}
          href={`${SITE_URL}/blog/rss.xml`}
        />
        {/* Canonical self-referencing */}
        <link rel="canonical" href={`${SITE_URL}/blog`} />
      </head>
      <body className="min-h-screen bg-white text-gray-900 dark:bg-gray-950 dark:text-gray-100 antialiased">
        <a href="#main-content" className="skip-link">تخطي إلى المحتوى الرئيسي</a>
        {children}
      </body>
    </html>
  );
}
