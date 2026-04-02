import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3002'),
  title: { default: 'المدونة القانونية | محاماة ذكية', template: '%s | محاماة ذكية' },
  description: 'مقالات قانونية متخصصة في القانون المغربي: قضايا الأسرة، الكراء، الشغل، العقار والقضايا التجارية.',
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large' } },
  openGraph: {
    siteName: 'محاماة ذكية',
    locale: 'ar_MA',
    type: 'website',
  },
  twitter: { card: 'summary_large_image', site: '@mohamatazakia' },
  alternates: { languages: { ar: '/', 'x-default': '/' } },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body className="min-h-screen bg-white text-gray-900 dark:bg-gray-950 dark:text-gray-100 antialiased">
        <a href="#main-content" className="skip-link">تخطي إلى المحتوى الرئيسي</a>
        {children}
      </body>
    </html>
  );
}
