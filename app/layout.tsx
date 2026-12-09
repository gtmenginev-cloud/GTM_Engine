import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { THEME_SCRIPT } from '@/components/shell/theme';
import '@/styles/tokens.css';
import '@/styles/base.css';

export const metadata: Metadata = {
  title: 'GTM Engine',
  description: 'Indexnine GTM Engine: four engines, one self-updating CRM, one Brain.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // data-theme is corrected from the gtm-theme cookie by THEME_SCRIPT before paint, hence suppressHydrationWarning (D57).
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Montserrat:wght@600;700&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
