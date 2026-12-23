import type { Metadata, Viewport } from 'next';
import '@/styles/theme.css';
import '@/styles/globals.css';
import { ThemeProvider } from '@/hooks/useTheme';
import { AuthProvider } from '@/hooks/useAuth';
import { PwaBootstrap } from '@/components/PwaBootstrap';

export const metadata: Metadata = {
  title: 'Krikbuzz Live — Real-Time AI Cricket Match Centre',
  description:
    'Live ball-by-ball cricket scoreboard with instant WebSocket sync, over predictions, AI-moderated fan chat, grounded AI Q&A, and offline PWA scorecard.',
  manifest: '/manifest.json',
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg'
  }
};

export const viewport: Viewport = {
  themeColor: '#0b5a39',
  width: 'device-width',
  initialScale: 1
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('krikbuzz-theme');
    var theme = (saved === 'light' || saved === 'dark')
      ? saved
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to live match
        </a>
        <PwaBootstrap />
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
