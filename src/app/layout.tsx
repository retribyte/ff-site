import type { Metadata } from 'next';
import { Geist, Geist_Mono, Lora, Silkscreen } from 'next/font/google';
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

const silkscreen = Silkscreen({
    variable: '--font-silkscreen',
    weight: ['400', '700'],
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

export const metadata: Metadata = {
    title: {
        default: 'Final Frontier',
        template: '%s - Final Frontier',
    },
    description: 'The archive of the Final Frontier universe: campaigns, characters, and more.',
};

// Runs before paint so the persisted theme applies without a flash.
// Uses the same localStorage key ('colorMode') as the legacy site.
// <html> is served with no data-theme (the :root tokens are dark), and this
// is the only place it's first set: Dark Reader's detector hint matches
// html[data-theme="dark"] at document start, so a server-rendered "dark"
// would make it switch off on pages about to turn light.
//
// After ThemeProvider reloads a dark -> light switch for Dark Reader (marker
// 'ff-darkreader-relight', same key as there), the page keeps the dark :root
// tokens until Dark Reader has themed it (it sets data-darkreader-mode on
// <html>), so no light frame shows before Dark Reader is back.
const themeInitScript = `
(function () {
    var html = document.documentElement;
    var mode = 'dark';
    try {
        var stored = localStorage.getItem('colorMode');
        if (stored === 'light' || stored === 'dark') {
            mode = stored;
        }
    } catch (e) {}
    var waitForDarkReader = false;
    try {
        waitForDarkReader = mode === 'light' && sessionStorage.getItem('ff-darkreader-relight') === '1';
        sessionStorage.removeItem('ff-darkreader-relight');
    } catch (e) {}
    if (!waitForDarkReader) {
        html.dataset.theme = mode;
        return;
    }
    var done = false;
    var observer;
    function finish() {
        if (done) return;
        done = true;
        if (observer) observer.disconnect();
        html.dataset.theme = 'light';
    }
    if (html.hasAttribute('data-darkreader-mode')) return finish();
    observer = new MutationObserver(function () {
        if (html.hasAttribute('data-darkreader-mode')) finish();
    });
    observer.observe(html, { attributes: true, attributeFilter: ['data-darkreader-mode'] });
    setTimeout(finish, 1500);
})();
`;

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const fontVars = `${geistSans.variable} ${geistMono.variable} ${silkscreen.variable} ${righteous.variable} ${lora.variable}`;

    return (
        <html lang='en' className={fontVars} suppressHydrationWarning>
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
