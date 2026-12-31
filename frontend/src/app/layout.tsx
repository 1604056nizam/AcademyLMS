import type { Metadata } from 'next';
import { Hind_Siliguri } from 'next/font/google';
import './globals.css';
import { LanguageProvider } from '@/context/LanguageContext';
import { AuthProvider } from '@/context/AuthContext';
import { SocketProvider } from '@/context/SocketContext';

const hindSiliguri = Hind_Siliguri({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'জিইকিউ একাডেমি — শিক্ষা ও যোগাযোগ প্ল্যাটফর্ম',
  description:
    'GEQ Academy — ভূমিকাভিত্তিক একাডেমি ব্যবস্থাপনা, শিক্ষক-শিক্ষার্থী সংযোগ, রিয়েল-টাইম চ্যাট এবং ফ্রি গুগল মিট।',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" className={hindSiliguri.className}>
      <body className="min-h-screen antialiased">
        <LanguageProvider>
          <AuthProvider>
            <SocketProvider>{children}</SocketProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
