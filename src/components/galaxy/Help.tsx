'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './galaxy.module.scss';

const INK = '#e9e4ff';

function Mark({ children }: { children: React.ReactNode }) {
    return (
        <svg className={styles.helpMark} viewBox='0 0 24 24' width='24' height='24' aria-hidden>
            {children}
        </svg>
    );
}

export function HelpButton() {
    const [open, setOpen] = useState(false);
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);
    return (
        <>
            <button type='button' className={styles.iconBtn} onClick={() => setOpen(true)} title='How to use the map' aria-label='How to use the map'>
                <b aria-hidden>?</b>
            </button>
            {open &&
                createPortal(
                    <div className={styles.helpWrap} onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
                        <div className={`pixel-panel ${styles.cModal} ${styles.help}`} role='dialog' aria-modal='true' aria-labelledby='galaxy-help-title'>
                            <h3 id='galaxy-help-title'>Getting around</h3>
                            <h4 className='pixel-label'>Galaxy</h4>
                            <dl>
                                <dt>Rotate</dt>
                                <dd>Drag, or drag one finger</dd>
                                <dt>Move</dt>
                                <dd>Right-drag, or drag two fingers. In the flat view, any drag moves.</dd>
                                <dt>Zoom</dt>
                                <dd>Scroll, or pinch</dd>
                                <dt>Open a system</dt>
                                <dd>Double-click or double-tap it</dd>
                            </dl>
                            <h4 className='pixel-label'>Star system</h4>
                            <dl>
                                <dt>Move</dt>
                                <dd>Drag</dd>
                                <dt>Zoom</dt>
                                <dd>Scroll, or pinch</dd>
                                <dt>Back out</dt>
                                <dd>Escape, or the arrow in the corner</dd>
                            </dl>
                            <h4 className='pixel-label'>Markers</h4>
                            <ul className={styles.helpMarks}>
                                <li><Mark><circle cx='12' cy='12' r='5' fill={INK} /></Mark>A star system</li>
                                <li><Mark><circle cx='12' cy='12' r='9' fill='none' stroke={INK} strokeWidth='2' strokeDasharray='3 3' /></Mark>Somewhere in that area, not pinned down</li>
                                <li><Mark><path d='M12 5l7 7-7 7-7-7z' fill={INK} /></Mark>A landmark</li>
                                <li><Mark><circle cx='12' cy='12' r='6.5' fill={INK} /></Mark>Bigger: visited in an episode</li>
                                <li><Mark><circle cx='12' cy='12' r='3.5' fill={INK} /></Mark>Smaller: no wiki article yet</li>
                            </ul>
                            <div className={styles.actions}>
                                <button type='button' className={styles.btn} onClick={() => setOpen(false)} autoFocus>Got it</button>
                            </div>
                        </div>
                    </div>,
                    document.body,
                )}
        </>
    );
}
