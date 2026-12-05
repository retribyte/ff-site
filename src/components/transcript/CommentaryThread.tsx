'use client';

import { useState } from 'react';
import { useSession } from '@/components/auth/SessionProvider';
import type { SlimCommentary } from '@/lib/transcript';
import styles from './commentary.module.scss';
import UserLink from '@/components/UserLink';
import RichText from '@/components/RichText';
import { decodeEntities } from '@/lib/html';
import PixelIcon from '@/components/PixelIcon';

interface Props {
    /** The line's notes collection through the proxy, where a new note is POSTed:
     *  a transcript message's or a story line's (notesUrl builds both) */
    notesUrl: string;
    initial?: SlimCommentary[];
}

/** Where a line's notes are added: a transcript message, or a story line. */
export function notesUrl(
    line: { episodeTitle: string; messageNo: number } | { storySlug: string; chapterNo: number; lineNo: number }
): string {
    return 'episodeTitle' in line
        ? `/site/ff/episodes/${encodeURIComponent(line.episodeTitle)}/messages/${line.messageNo}/commentaries`
        : `/site/ff/stories/${encodeURIComponent(line.storySlug)}/chapters/${line.chapterNo}/lines/${line.lineNo}/commentaries`;
}

interface Envelope {
    status: 'success' | 'error';
    message?: string;
    data?: { id: number; content: string; creatorId: number; creator?: { username: string } };
}

// Margin notes on a transcript or story line. Reads come with the lines;
// after that the thread owns its own state via the authenticated proxy.
export default function CommentaryThread({ notesUrl: collectionUrl, initial }: Props) {
    const { user } = useSession();
    const [notes, setNotes] = useState<SlimCommentary[]>(initial ?? []);
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState('');
    const [editingId, setEditingId] = useState<number | null>(null);
    const [editDraft, setEditDraft] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    // Nothing to show: no notes, and no one logged in to add one
    if (notes.length === 0 && !user) return null;

    const add = async () => {
        if (!draft.trim()) return;
        setBusy(true);
        setError(null);
        try {
            const res = await fetch(collectionUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: draft.trim() }),
            });
            const envelope = (await res.json()) as Envelope;
            if (!res.ok || envelope.status === 'error' || !envelope.data) {
                setError(envelope.message ?? 'Save failed');
                return;
            }
            setNotes((prev) => [
                ...prev,
                {
                    id: envelope.data!.id,
                    content: envelope.data!.content,
                    creatorId: envelope.data!.creatorId,
                    creatorName: envelope.data!.creator?.username ?? (user?.username ?? 'you'),
                },
            ]);
            setDraft('');
        } catch {
            setError('The lore server is not answering');
        } finally {
            setBusy(false);
        }
    };

    const saveEdit = async (id: number) => {
        if (!editDraft.trim()) return;
        setBusy(true);
        setError(null);
        try {
            const res = await fetch(`/site/ff/commentaries/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: editDraft.trim() }),
            });
            const envelope = (await res.json()) as Envelope;
            if (!res.ok || envelope.status === 'error' || !envelope.data) {
                setError(envelope.message ?? 'Save failed');
                return;
            }
            setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, content: envelope.data!.content } : n)));
            // only close the editor if it's still this note's
            setEditingId((current) => (current === id ? null : current));
        } catch {
            setError('The lore server is not answering');
        } finally {
            setBusy(false);
        }
    };

    const remove = async (id: number) => {
        setBusy(true);
        setError(null);
        try {
            const res = await fetch(`/site/ff/commentaries/${id}`, { method: 'DELETE' });
            if (!res.ok && res.status !== 204) {
                setError('Delete failed');
                return;
            }
            setNotes((prev) => prev.filter((n) => n.id !== id));
        } catch {
            setError('The lore server is not answering');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={styles.thread}>
            <button
                type='button'
                className={styles.chip}
                data-empty={notes.length === 0 || undefined}
                data-many={notes.length > 9 || undefined}
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                // The rail beside a line is narrow: just the count, spelled out for hover and screen readers
                aria-label={notes.length > 0 ? `${notes.length} note${notes.length === 1 ? '' : 's'}` : 'add a note'}
                title={notes.length > 0 ? `${notes.length} note${notes.length === 1 ? '' : 's'}` : 'add a note'}
            >
                <PixelIcon name='pencil' />
                {notes.length > 0 && <span>{notes.length}</span>}
            </button>

            {open && (
                <div className={styles.panel}>
                    {notes.map((note) => (
                        <div key={note.id} className={styles.note}>
                            <UserLink username={note.creatorName} className={styles.noteAuthor} />
                            {editingId === note.id ? (
                                <span className={styles.editRow}>
                                    <textarea
                                        value={editDraft}
                                        onChange={(e) => setEditDraft(e.target.value)}
                                        rows={2}
                                        aria-label='Edit note'
                                    />
                                    <span className={styles.noteActions}>
                                        <button type='button' onClick={() => saveEdit(note.id)} disabled={busy}>
                                            save
                                        </button>
                                        <button type='button' onClick={() => setEditingId(null)} disabled={busy}>
                                            cancel
                                        </button>
                                    </span>
                                </span>
                            ) : (
                                <>
                                    <RichText html={note.content} className={styles.noteContent} />
                                    {user && (user.id === note.creatorId || user.role === 'ADMIN') && (
                                        <span className={styles.noteActions}>
                                            <button
                                                type='button'
                                                disabled={busy}
                                                onClick={() => {
                                                    setEditingId(note.id);
                                                    setEditDraft(decodeEntities(note.content));
                                                }}
                                            >
                                                edit
                                            </button>
                                            <button type='button' onClick={() => remove(note.id)} disabled={busy}>
                                                ✕
                                            </button>
                                        </span>
                                    )}
                                </>
                            )}
                        </div>
                    ))}

                    {user ? (
                        <div className={styles.addRow}>
                            <textarea
                                value={draft}
                                onChange={(e) => setDraft(e.target.value)}
                                placeholder='add a margin note…'
                                rows={2}
                                aria-label='New note'
                            />
                            <button type='button' onClick={add} disabled={busy || !draft.trim()}>
                                {busy ? '…' : 'save note'}
                            </button>
                        </div>
                    ) : (
                        <p className='pixel-label'>log in to add notes</p>
                    )}

                    {error && (
                        <p className={styles.error} role='alert'>
                            ✖ {error}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
