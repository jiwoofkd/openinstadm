import type { Metadata, Viewport } from 'next';
import { Gowun_Batang, Gowun_Dodum } from 'next/font/google';
import './globals.css';

const serif = Gowun_Batang({ weight: ['400', '700'], subsets: ['latin'], variable: '--font-serif', display: 'swap', preload: false });
const sans = Gowun_Dodum({ weight: ['400'], subsets: ['latin'], variable: '--font-sans', display: 'swap', preload: false });

export const metadata: Metadata = {
  title: '미열 인연연구소 · MIYEOL CONNECTION LAB',
  description: '미열에 방문해야만 알 수 있는 인연.',
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#6b1d2a' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${serif.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
