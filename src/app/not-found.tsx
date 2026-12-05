import { imageSrc } from '@/lib/images';

export default function NotFound() {
    return (
        <div
            className='pixel-panel'
            style={{ maxWidth: '28rem', margin: '4rem auto 4rem round(down, (100% - min(28rem, 100%)) / 2, 1px)', padding: '1.5rem', textAlign: 'center' }}
        >
            <p className='pixel-label pixel-center' style={{ color: 'var(--accent-2)' }}>
                <span className='pixel-glyph' aria-hidden>⚠</span> 404 not found <span className='pixel-glyph' aria-hidden>⚠</span>
            </p>
            <h2>Page Not Found</h2>
            <p style={{ color: 'var(--text-muted)' }}>
                What are you looking for? This page doesn&apos;t exist.
            </p>
            <img src={imageSrc('https://booru.vortox.space/_images/9ba1671830f52c3fc1d7bd204e90740e')} alt='Emmett looking uncomfortable' />
            <p className='pixel-label pixel-center'>error code: VCOMM-404</p>
        </div>
    );
}