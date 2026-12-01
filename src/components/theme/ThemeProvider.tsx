'use client';

import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';

export type ColorMode = 'light' | 'dark';

// The <html data-theme> attribute is the source of truth — the pre-paint
// script in layout.tsx stamps it before React ever runs. We mirror it into
// React state via useSyncExternalStore so hydration stays clean.
function subscribe(onChange: () => void) {
    const observer = new MutationObserver(onChange);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
}

function getSnapshot(): ColorMode {
    return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

// Must match the key the init script in layout.tsx reads. (Not imported there:
// exports of a 'use client' module arrive in server components as references.)
const DARK_READER_RELIGHT_KEY = 'ff-darkreader-relight';

// Dark Reader's detector hint for vortox.space matches html[data-theme="dark"];
// once it matches, Dark Reader turns itself off for the rest of the page's life
// and its content script records that in this (undocumented) sessionStorage
// key. Switching to light then needs a reload for Dark Reader to theme it.
function darkReaderStoodDown(): boolean {
    try {
        return sessionStorage.getItem('__darkreader__wasEnabledForHost') === 'false';
    } catch {
        return false; // storage blocked: Dark Reader can't have written the flag either
    }
}

function getServerSnapshot(): ColorMode {
    return 'dark';
}

const ThemeContext = createContext<{ colorMode: ColorMode; toggleColorMode: () => void }>({
    colorMode: 'dark',
    toggleColorMode: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const colorMode = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

    const toggleColorMode = useCallback(() => {
        const next = getSnapshot() === 'dark' ? 'light' : 'dark';
        try {
            localStorage.setItem('colorMode', next);
        } catch {
            // private browsing etc. — theme just won't persist
        }
        if (next === 'light' && darkReaderStoodDown()) {
            // Stay dark through the reload; the init script in layout.tsx
            // switches to light once Dark Reader is back.
            try {
                sessionStorage.setItem(DARK_READER_RELIGHT_KEY, '1');
            } catch {
                // unreachable in practice: darkReaderStoodDown() read sessionStorage
            }
            location.reload();
            return;
        }
        document.documentElement.dataset.theme = next;
    }, []);

    return <ThemeContext.Provider value={{ colorMode, toggleColorMode }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
    return useContext(ThemeContext);
}
