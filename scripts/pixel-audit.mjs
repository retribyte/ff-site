// Off-pixel audit: lists runs of pixel-font (Ari) text that start at a fractional x.
//
// Ari's pixel is 1/11 em, so 11px text is crisp only when it starts on a whole screen
// pixel; browsers snap text vertically but not horizontally. This reads layout only, so
// Playwright's headless shell is fine here (it is NOT fine for judging how text looks:
// it snaps glyphs on its own; see PLAN-pixel-grid.md).
//
// usage: node scripts/pixel-audit.mjs [--base=http://localhost:3001] [--all] <width> <route>...
//   e.g. node scripts/pixel-audit.mjs 1281 / /archives/ff2 /characters
//
// Needs the dev servers running and Playwright (not a dependency of this repo): run it
// from a folder where `npm i playwright` was done, or set PLAYWRIGHT to that package's
// path. CHROMIUM may point at a browser binary when Playwright's own is missing.
// It signs in with DEV_LOGIN_USER / DEV_LOGIN_PASSWORD from final-frontier/.env.dev-login
// (or DEV_LOGIN_FILE); without them it audits signed out.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}`));
const base = (flag('base')?.split('=')[1] ?? 'http://localhost:3001').replace(/\/$/, '');
const showAll = Boolean(flag('all'));
const [width, ...routes] = args.filter((a) => !a.startsWith('--'));
if (!width || !routes.length) {
    console.error('usage: node scripts/pixel-audit.mjs [--base=URL] [--all] <width> <route>...');
    process.exit(2);
}

const require = createRequire(path.join(process.cwd(), 'noop.js'));
let chromium;
try {
    ({ chromium } = require(process.env.PLAYWRIGHT ?? 'playwright'));
} catch {
    console.error('Playwright not found: `npm i playwright` in the current folder, or set PLAYWRIGHT.');
    process.exit(2);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const loginFile = process.env.DEV_LOGIN_FILE ?? path.resolve(here, '../../../.env.dev-login');
const env = fs.existsSync(loginFile)
    ? Object.fromEntries(fs.readFileSync(loginFile, 'utf8').split('\n')
        .filter((l) => l.includes('=') && !l.startsWith('#'))
        .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]))
    : {};

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await (await browser.newContext({ viewport: { width: +width, height: 900 } })).newPage();
if (env.DEV_LOGIN_USER && env.DEV_LOGIN_PASSWORD) {
    await page.goto(`${base}/login`);
    await page.fill('input[type=text]', env.DEV_LOGIN_USER);
    await page.fill('input[type=password]', env.DEV_LOGIN_PASSWORD);
    await Promise.all([
        page.waitForURL((u) => !u.pathname.startsWith('/login')),
        page.click('button[type=submit]'),
    ]);
} else {
    console.log('(no dev login found: auditing signed out)');
}

// Runs in the page. Every character of every text node set in Ari is checked,
// not just where the run starts: a glyph Ari lacks falls back to another font
// at a fractional width and shifts everything after it, and a wrapped or
// centred line can start anywhere.
function audit() {
    const rows = [];
    let n = 0;
    const frac = (v) => Math.abs(v * devicePixelRatio - Math.round(v * devicePixelRatio)) > 0.05;
    // CSS module classes read file-module-scss-module__hash__local: show file.local.
    const name = (el) => {
        const cls = el.className.toString().split(' ')[0];
        const m = cls.match(/^(.+?)-module-scss-module__[^_]+__(.+)$/);
        return m ? `${m[1]}.${m[2]}` : cls || el.tagName.toLowerCase();
    };
    const r = document.createRange();
    for (const el of document.body.querySelectorAll('*')) {
        if (!(el instanceof HTMLElement)) continue;
        if (!/^["']?ari["']?(,|$)/i.test(getComputedStyle(el).fontFamily)) continue;
        // a glyph Ari lacks, drawn by a fallback font in its own whole-pixel box
        if (el.classList.contains('pixel-glyph')) continue;
        for (const text of el.childNodes) {
            if (text.nodeType !== 3 || !text.textContent.trim()) continue;
            r.selectNodeContents(text);
            if (!r.getClientRects().length) continue;
            n++;
            const str = text.textContent;
            let bad = -1;
            let x = 0;
            for (let i = 0; i < str.length; i++) {
                if (/\s/.test(str[i]) || (str.codePointAt(i) > 0xffff && i++ >= 0)) continue;
                r.setStart(text, i);
                r.setEnd(text, i + 1);
                const rect = r.getClientRects()[0];
                if (rect && rect.width && frac(rect.left)) { bad = i; x = rect.left; break; }
            }
            if (bad < 0) continue;
            const first = str.search(/\S/);
            let where = '';
            if (bad > first) {
                where = `  <- after "${str.slice(Math.max(first, bad - 3), bad).trim()}"`;
            } else {
                let cause = el;
                for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
                    if (frac(p.getBoundingClientRect().left)) cause = p;
                }
                if (cause !== el) where = `  <- ${name(cause)} x=${cause.getBoundingClientRect().left.toFixed(2)}`;
            }
            rows.push(`${name(el)} x=${x.toFixed(2)} "${str.trim().slice(0, 24)}"${where}`);
        }
    }
    return { n, rows };
}

let total = 0;
let off = 0;
for (const route of routes) {
    let res;
    try {
        await page.goto(base + route, { waitUntil: 'networkidle' });
        await page.waitForTimeout(600);
        res = await page.evaluate(audit);
    } catch (e) {
        console.log(`${route}: failed (${e.message.split('\n')[0]})`);
        continue;
    }
    total += res.n;
    off += res.rows.length;
    console.log(`${route}: ${res.rows.length}/${res.n} off-pixel`);
    const unique = [...new Set(res.rows)];
    for (const row of showAll ? unique : unique.slice(0, 8)) console.log('   ', row);
}
console.log(`TOTAL ${off}/${total} off-pixel`);
await browser.close();
