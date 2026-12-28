import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const font = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font', display: 'swap' });
export const metadata: Metadata = {
  title: 'CafeSync | Ubah laporan kasir CSV jadi insight bisnis',
  description: 'Pilih file CSV penjualan kafe Anda dan langsung lihat menu penghasil omzet, jam ramai, dan saran yang bisa dijalankan. Tanpa daftar, tanpa pengaturan.',
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' }, appleWebApp: { capable: true, title: 'CafeSync' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#ffffff' };
const theme = `try{var t=localStorage.getItem('cafesync-tema')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch(e){t='light'}document.documentElement.dataset.theme=t`;
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="id" className={font.variable} suppressHydrationWarning><body><script dangerouslySetInnerHTML={{ __html: theme }} />{children}</body></html>;
}
