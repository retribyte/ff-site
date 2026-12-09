// Strips color-space tags from WebP or PNG files in place, without re-encoding them: the
// picture's own bytes are kept exactly, only the tags go.
//
//   node scripts/untag-image.mjs public/galaxy/still.webp
//
// Why: a color-managed browser converts a tagged picture into the screen's profile, while the
// untagged CSS and SVG drawn over or beside it are not, so on a wide-gamut screen the two stop
// matching (the portraits' sRGB-tagged avatars had the same trouble: ff-server's
// stripColorSpace). Browsers tag what they save, so a picture saved from the dev-only
// /galaxy/still page needs this before it is committed.
//
// WebP: drops the ICCP chunk and clears VP8X's ICC flag. PNG: drops sRGB, gAMA, cHRM, iCCP,
// cICP, mDCV and cLLI (the same list as stripColorSpace).

import { readFileSync, writeFileSync } from 'node:fs';

const PNG_TAGS = new Set(['sRGB', 'gAMA', 'cHRM', 'iCCP', 'cICP', 'mDCV', 'cLLI']);

function untagWebp(buf) {
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') throw new Error('not a WebP file');
    const kept = [];
    let removed = 0;
    for (let i = 12; i < buf.length; ) {
        const tag = buf.toString('ascii', i, i + 4);
        const size = buf.readUInt32LE(i + 4);
        const end = i + 8 + size + (size & 1);
        const chunk = Buffer.from(buf.subarray(i, end));
        if (tag === 'ICCP') removed++;
        else {
            // VP8X's first byte holds the feature flags; 0x20 says an ICC profile follows
            if (tag === 'VP8X') chunk[8] &= ~0x20;
            kept.push(chunk);
        }
        i = end;
    }
    const body = Buffer.concat(kept);
    const head = Buffer.alloc(12);
    head.write('RIFF', 0, 'ascii');
    head.writeUInt32LE(4 + body.length, 4);
    head.write('WEBP', 8, 'ascii');
    return { out: Buffer.concat([head, body]), removed };
}

function untagPng(buf) {
    const SIGNATURE = '89504e470d0a1a0a';
    if (buf.subarray(0, 8).toString('hex') !== SIGNATURE) throw new Error('not a PNG file');
    const kept = [buf.subarray(0, 8)];
    let removed = 0;
    for (let i = 8; i < buf.length; ) {
        const size = buf.readUInt32BE(i);
        const tag = buf.toString('ascii', i + 4, i + 8);
        const end = i + 12 + size;
        if (PNG_TAGS.has(tag)) removed++;
        else kept.push(buf.subarray(i, end));
        i = end;
    }
    return { out: Buffer.concat(kept), removed };
}

const files = process.argv.slice(2);
if (!files.length) {
    console.error('usage: node scripts/untag-image.mjs <file.webp|file.png>...');
    process.exit(1);
}
for (const file of files) {
    const buf = readFileSync(file);
    const { out, removed } = buf.toString('ascii', 0, 4) === 'RIFF' ? untagWebp(buf) : untagPng(buf);
    if (removed) writeFileSync(file, out);
    console.log(`${file}: ${removed ? `removed ${removed} tag chunk(s), ${buf.length - out.length} bytes` : 'already untagged'}`);
}
