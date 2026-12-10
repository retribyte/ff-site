'use client';

import { useEffect, useRef } from 'react';

/**
 * Throttled to one pick per frame so slow redraws don't queue behind a dragged picker. Uncontrolled
 * so React never pushes an older value back mid-drag.
 */
export default function ColourInput({ value, onPick, label }: { value: string; onPick: (hex: string) => void; label: string }) {
    const ref = useRef<HTMLInputElement>(null);
    const waiting = useRef<string | null>(null);
    const frame = useRef(0);
    // A render may still carry an older pick back as `value`; don't write it over a newer one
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
