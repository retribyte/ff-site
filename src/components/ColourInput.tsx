'use client';

import { useEffect, useRef } from 'react';

/**
 * A colour input that passes on at most one pick per frame. A browser's picker (Chrome's
 * colour field, a colour wheel) fires on every mouse move while it is dragged, and each pick
 * redraws whatever it colours (the portrait, the galaxy map); taking only the latest pick each frame keeps a slow redraw from
 * queueing up behind the mouse. The input is left uncontrolled so React never pushes an older
 * value back into it mid-drag; it follows `value` again whenever no pick is waiting.
 */
export default function ColourInput({ value, onPick, label }: { value: string; onPick: (hex: string) => void; label: string }) {
    const ref = useRef<HTMLInputElement>(null);
    const waiting = useRef<string | null>(null);
    const frame = useRef(0);
    // Picks already passed on: a render can still be carrying an older one of them back as
    // `value` while the input shows a newer pick, and that must not be written back over it.
    const echoes = useRef(new Set<string>());
    const latest = useRef(onPick);
    useEffect(() => {
        latest.current = onPick;
    });
    useEffect(() => {
        if (echoes.current.has(value)) {
            if (waiting.current === null && ref.current?.value === value) echoes.current.clear();
            return;
        }
        echoes.current.clear();
        if (ref.current && waiting.current === null && ref.current.value !== value) ref.current.value = value;
    }, [value]);
    useEffect(() => () => cancelAnimationFrame(frame.current), []);
    const pick = (hex: string) => {
        waiting.current = hex;
        frame.current ||= requestAnimationFrame(() => {
            frame.current = 0;
            const next = waiting.current;
            waiting.current = null;
            if (next) {
                echoes.current.add(next);
                latest.current(next);
            }
        });
    };
    return <input ref={ref} type='color' defaultValue={value} onChange={(e) => pick(e.target.value)} aria-label={label} />;
}
