import { describe, expect, it } from 'vitest';
import { canonicalRedirectUrl, requestHost } from './canonicalHost';

describe('requestHost', () => {
    it('prefers the last X-Forwarded-Host entry, then Host', () => {
        expect(requestHost('vortox.space', '127.0.0.1:3001')).toBe('vortox.space');
        expect(requestHost('evil.example.com, vortox.space', '127.0.0.1:3001')).toBe('vortox.space');
        expect(requestHost(undefined, 'WWW.Vortox.Space:443')).toBe('www.vortox.space');
        expect(requestHost(null, null)).toBeNull();
    });
});

describe('canonicalRedirectUrl', () => {
    const c = 'vortox.space';
    it('sends www to the canonical host', () => {
        expect(canonicalRedirectUrl(c, 'www.vortox.space', '/archives/ff2?x=1')).toBe('https://vortox.space/archives/ff2?x=1');
    });
    it('leaves other hosts, loopback, ACME challenges and dev alone', () => {
        expect(canonicalRedirectUrl(c, 'other.example.com', '/')).toBeNull();
        expect(canonicalRedirectUrl(c, 'vortox.space', '/')).toBeNull();
        expect(canonicalRedirectUrl(c, '127.0.0.1', '/')).toBeNull();
        expect(canonicalRedirectUrl(c, 'www.vortox.space', '/.well-known/acme-challenge/x')).toBeNull();
        expect(canonicalRedirectUrl(undefined, 'www.vortox.space', '/')).toBeNull();
    });
});
