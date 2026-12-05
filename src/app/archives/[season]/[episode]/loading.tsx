export default function EpisodeLoading() {
    return (
        <main
            style={{
                maxWidth: 'var(--reader-width)',
                margin: '0 auto 0 round(down, (100% - min(var(--reader-width), 100%)) / 2, 1px)',
                padding: '4rem 1.25rem',
                textAlign: 'center',
            }}
        >
            <p className='pixel-label pixel-center'>
                tuning into transmission<span className='blink'>▌</span>
            </p>
        </main>
    );
}
