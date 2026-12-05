import type { Metadata } from 'next';
import { Geist, Geist_Mono, Lora } from 'next/font/google';
import localFont from 'next/font/local';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { SessionProvider } from '@/components/auth/SessionProvider';
import PasswordChangeGate from '@/components/auth/PasswordChangeGate';
import Navbar from '@/components/navbar/Navbar';
import Footer from '@/components/footer/Footer';
import './globals.scss';

const geistSans = Geist({
    variable: '--font-geist-sans',
    subsets: ['latin'],
});

const geistMono = Geist_Mono({
    variable: '--font-geist-mono',
    subsets: ['latin'],
});

// Reading face for the CYOA chronicle's long-form narration
const lora = Lora({
    variable: '--font-lora',
    subsets: ['latin'],
    style: ['normal', 'italic'],
});

const righteous = localFont({
    src: '../assets/fonts/Righteous-Regular.ttf',
    variable: '--font-righteous',
});

// Pixel face: Ari-W9500 (OFL 1.1, see ari-w9500/OFL.txt). Its pixel is 1/11 em, so it is only
// crisp at 11px, 22px, 33px... Display is the family's own Black (900) cut. Condensed is a
// separate family because next/font/local can't declare font-stretch per file; it isn't
// preloaded, and the browser only fetches it once something uses --font-pixel-condensed.
const ari = localFont({
    src: [
        { path: '../assets/fonts/ari-w9500/ari-w9500.woff2', weight: '400' },
        { path: '../assets/fonts/ari-w9500/ari-w9500-bold.woff2', weight: '700' },
        { path: '../assets/fonts/ari-w9500/ari-w9500-display.woff2', weight: '900' },
    ],
    variable: '--font-ari',
    adjustFontFallback: false,
});
const ariCondensed = localFont({
    src: [
        { path: '../assets/fonts/ari-w9500/ari-w9500-condensed.woff2', weight: '400' },
        { path: '../assets/fonts/ari-w9500/ari-w9500-condensed-bold.woff2', weight: '700' },
        { path: '../assets/fonts/ari-w9500/ari-w9500-condensed-display.woff2', weight: '900' },
    ],
    variable: '--font-ari-condensed',
    adjustFontFallback: false,
    preload: false,
});

export const metadata: Metadata = {
    title: {
        default: 'Final Frontier',
        template: '%s - Final Frontier',
    },
    description: 'The archive of the Final Frontier universe: campaigns, characters, and more.',
};

// Runs before paint so the persisted theme applies without a flash.
// Uses the same localStorage key ('colorMode') as the legacy site.
const themeInitScript = `
try {
    var mode = localStorage.getItem('colorMode');
    if (mode === 'light' || mode === 'dark') {
        document.documentElement.dataset.theme = mode;
    }
} catch (e) {}
`;

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const fontVars = `${geistSans.variable} ${geistMono.variable} ${ari.variable} ${ariCondensed.variable} ${righteous.variable} ${lora.variable}`;

    return (
        <html lang='en' data-theme='dark' className={fontVars} suppressHydrationWarning>
            <body>
                <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
                <ThemeProvider>
                    <SessionProvider>
                        <PasswordChangeGate />
                        <Navbar />
                        {children}
                        <Footer />
                    </SessionProvider>
                </ThemeProvider>
            </body>
        </html>
    );
}
