export default function StoriesLoading() {
    return (
        <main
            style={{
                maxWidth: '60rem',
                margin: '0 auto 0 round(down, (100% - min(60rem, 100%)) / 2, 1px)',
                padding: '4rem 1.25rem',
                textAlign: 'center',
            }}
        >
            <p className='pixel-label pixel-center'>
                scanning the shelf<span className='blink'>▌</span>
            </p>
        </main>
    );
}
