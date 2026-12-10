import type { Metadata } from 'next';
import { Inter, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import ClientLayout from './client-layout';
import Header from '@/components/header';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Intervox – Simulasi & Evaluasi Wawancara Kerja AI',
  description:
    'Platform latihan wawancara suara real-time dengan evaluasi metode STAR, deteksi ekspresi wajah, dan validasi dosen pembimbing.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${inter.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans bg-[#FAF9F7] text-[#111318] antialiased min-h-screen flex flex-col selection:bg-[#EFF4FF] selection:text-[#1D4ED8]" suppressHydrationWarning>
        <ClientLayout>
          <Header />
          <main className="flex-1 flex flex-col">
            {children}
          </main>
        </ClientLayout>
      </body>
    </html>
  );
}
