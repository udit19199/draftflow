import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'DraftFlow — Collaborative Documents',
  description:
    'Collaborative rich-text document workspace with server-enforced sharing, file import, and Markdown or PDF export.',
};

interface RootLayoutProps {
  children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-[#F9FBFD] font-sans text-[#1F1F1F] antialiased">
        {children}
      </body>
    </html>
  );
}
