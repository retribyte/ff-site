// Friendly error panel for when the ff-server API can't be reached.
export default function SignalLost({ detail }: { detail?: string }) {
    return (
        <div
            className='pixel-panel'
            style={{ maxWidth: '28rem', margin: '4rem auto 4rem round(down, (100% - min(28rem, 100%)) / 2, 1px)', padding: '1.5rem', textAlign: 'center' }}
        >
            <p className='pixel-label pixel-center' style={{ color: 'var(--accent-2)' }}>
                <span className='pixel-glyph' aria-hidden>⚠</span> signal lost <span className='pixel-glyph' aria-hidden>⚠</span>
            </p>
            <h2>No response from the archive</h2>
            <p style={{ color: 'var(--text-muted)' }}>
                The lore server isn&apos;t answering{detail ? ` (${detail})` : ''}. Make sure ff-server is running,
                then refresh.
            </p>
            <p className='pixel-label'>error code: VCOMM-0</p>
        </div>
    );
}
