// Requests by www. get a 308 to CANONICAL_HOST (used by src/proxy.ts). Unset
// CANONICAL_HOST (dev) = off. Copy in ff-server's src/utils/canonical-host.ts: keep in step.

/**
 * A proxy appends its own X-Forwarded-Host after any the client sent, so only the last
 * entry is trustworthy. Without the header, it's Host.
 */
export function requestHost(forwardedHost: string | null | undefined, host: string | null | undefined): string | null {
    const raw = forwardedHost ? forwardedHost.split(',').at(-1) : host;
    const name = raw?.trim().toLowerCase().replace(/:\d+$/, '');
    return name || null;
}

/** Where to send this request, or null to serve it here. */
export function canonicalRedirectUrl(
    canonical: string | null | undefined,
    host: string | null,
    pathAndQuery: string
): string | null {
    if (!canonical || !host || host === canonical) return null;
    if (pathAndQuery.startsWith('/.well-known/acme-challenge/')) return null;
    if (host === `www.${canonical}`) return `https://${canonical}${pathAndQuery}`;
    return null;
}
