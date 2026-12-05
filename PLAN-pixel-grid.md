# Plan: put ff-site's layout on a whole-pixel grid

Status: **done** (2026-12-05, branch `pixel-grid`). The audit went from 1,048 of 1,162 runs
off-pixel to 0 at 390px and 5 or 6 at 979, 1280 and 1281px. Those last few are the two accepted cases
listed in `docs/pixel-font.md`. Where the work differed from the plan:

- **Step 2 font sizes** go to **even** px (the user's choice), not the nearest whole px.
- **The test** (`src/styles/pixelGrid.test.ts`) also fails odd font sizes and fractional px.
- **`auto-grid`** keeps its stretch-to-fill look. Each column is computed in CSS as a whole px
  (`round()` and typed division, which work in LibreWolf and Chromium); the plan's fixed px
  columns would have stopped stretching. `fill-columns` and `even-columns` do the same for other
  grids.
- **Centred pixel text** turned out to be a wider cause than the 8 measured pages showed: every
  `text-align: center` header, card label and loading screen. Fixed with the `pixel-center` mixin
  and class: a rounded `left: 50%` plus a rounded `translate: -50%`.
- **The audit checks every character**, not only where a run starts, so a fallback glyph
  mid-run (`⌁`, `⇄`, `▲`, `⭑`...) shows up. Glyphs Ari lacks went into `.pixel-glyph` boxes or
  `PixelIcon` SVGs, and `⭑` separators became punctuation.
- **The navbar** needed no fixed brand width: at 1280 and 1281px its links were already on the
  grid once the padding was normalized.

What follows is the plan as written, kept for its reasoning.

## Why

The site's pixel font is being switched from Silkscreen to **Ari-W9500**. Ari's pixel is 1/11 em,
so it is only crisp at **11px, 22px, 33px…**, and only when each run of text **starts on a whole
screen pixel**. The second condition is the problem this plan fixes.

What we measured in the user's real browsers (Chrome via Flatpak and LibreWolf, Linux/KDE at 100%
scale, `devicePixelRatio` 1):

- Both browsers snap text **vertically** but **not horizontally**.
- Ari at 11px starting at x = 0 renders with 0% grey (anti-aliased) pixels. The same text at
  x = 11.2px is 79% grey: visibly blurry.
- On 8 representative pages at 1280px wide, **1,065 of 1,188 Ari text runs (90%) start at a
  fractional x**.

Those fractions come from the stylesheets. 43% of the site's rem values (535 of 1,253) don't come
out to whole pixels at the 16px root: 0.35rem = 5.6px, 0.4rem = 6.4px, 0.7rem = 11.2px, and so on.
They add up across padding, gaps and margins. A few layout patterns (centred glyphs, `fr` grids,
auto-centred columns) add more fractions on top.

A runtime script that nudged text onto whole pixels was tried and **removed** at the user's request.
Fix the cause in CSS instead.

## Rulings from the user (don't re-ask)

1. **Every length must come out to a whole pixel**: any whole pixel is allowed.
2. **Prefer multiples of 2px or 4px**, i.e. rem in steps of **0.125rem** or **0.25rem**.
3. **Under 4px, use `px`**, not rem (borders, hairlines, 1–3px nudges). Anything that would be
   "0.125rem" is in practice a border-ish value and should be px.
4. Pixel-font sizes stay on the font's grid via the existing tokens (`--pixel-sm`/`--pixel-md` =
   11px, `--pixel-lg` = 22px). Letter-spacing on pixel text is `0` or whole pixels.
5. The user made commit `a212a89` themselves out of frustration with the random spacing. Values
   like 0.55rem were not deliberate design choices. Normalizing them is wanted, not a risk.

## Current state of the code (uncommitted, galaxy worktree)

All of this sits uncommitted in `final-frontier/.worktrees/ff-site-galaxy-proto`, on local branch
`prototype-galaxy-map`, which tracks `origin/galaxy-map`. It's site-wide work unrelated to the
galaxy map. **Move it to its own branch off `main` before committing** (ask the user if unsure).

- **Ari installed:** `src/assets/fonts/ari-w9500/`, six woff2 files plus `OFL.txt`, loaded in
  `src/app/layout.tsx` with `next/font/local`.
  - `--font-pixel` has weights 400 Regular, 700 Bold and 900 Display.
  - `--font-pixel-condensed` holds the condensed cuts. It is a separate family because
    next/font/local can't set font-stretch per file.
  - Silkscreen and the Pixellari trial are gone.
- **Pixel tokens** in `src/styles/_tokens.scss`: `--pixel-sm`, `--pixel-md`, `--pixel-lg`,
  `--pixel-heavy` (900) and `--pixel-track` (0). About 45 SCSS files already point at them, and the
  old 16px tier (nav links, breadcrumbs, `.pixel-label`) uses Display weight.
- **Snapper removed:** `PixelSnap` no longer exists.
- **Out of scope:** the galaxy system view's star label (`.starName`, 13px SVG text inside the
  zoomed diagram) is excluded. Its size is the user's call.

## Step 1: normalize spacing and size values

Applies to padding, margin, gap, inset/top/left, widths/heights/tracks, shadows and mixin
arguments: everything that isn't a font size.

**Rule:** round to the nearest even pixel. If the result is under 4px, write it in px; otherwise
write it in rem as a multiple of 0.125rem. The table below applies that rule to every off-grid value
in the tracked stylesheets (prototype folder excluded). The count is occurrences.

| Now | = px | Count | Becomes |
|---|---|---|---|
| 0.1rem | 1.6px | 6 | 2px |
| 0.15rem | 2.4px | 8 | 2px |
| 0.2rem | 3.2px | 35 | 3px |
| 0.3rem | 4.8px | 38 | 0.25rem (4px) |
| 0.35rem | 5.6px | 57 | 0.375rem (6px) |
| 0.4rem | 6.4px | 71 | 0.375rem (6px) |
| 0.45rem | 7.2px | 10 | 0.5rem (8px) |
| 0.55rem | 8.8px | 7 | 0.5rem (8px) |
| 0.6rem | 9.6px | 58 | 0.625rem (10px) |
| 0.62rem | 9.92px | 1 | 0.625rem (10px) |
| 0.65rem | 10.4px | 7 | 0.625rem (10px) |
| 0.7rem | 11.2px | 16 | 0.75rem (12px) |
| 0.8rem | 12.8px | 6 | 0.75rem (12px) |
| 0.82rem | 13.12px | 5 | 0.875rem (14px) |
| 0.85rem | 13.6px | 14 | 0.875rem (14px) |
| 0.9rem | 14.4px | 4 | 0.875rem (14px) |
| 0.92rem | 14.72px | 1 | 0.875rem (14px) |
| 0.95rem | 15.2px | 3 | 1rem (16px) |
| 1.05rem | 16.8px | 1 | 1rem (16px) |
| 1.1rem | 17.6px | 1 | 1.125rem (18px) |
| 1.15rem | 18.4px | 1 | 1.125rem (18px) |
| 1.2rem | 19.2px | 2 | 1.25rem (20px) |
| 1.3rem | 20.8px | 3 | 1.25rem (20px) |
| 1.35rem | 21.6px | 2 | 1.375rem (22px) |
| 1.4rem | 22.4px | 1 | 1.375rem (22px) |
| 1.6rem | 25.6px | 2 | 1.625rem (26px) |
| 1.7rem | 27.2px | 1 | 1.75rem (28px) |
| 2.1rem | 33.6px | 3 | 2.125rem (34px) |
| 2.2rem | 35.2px | 3 | 2.25rem (36px) |
| 2.35rem | 37.6px | 1 | 2.375rem (38px) |
| 2.4rem | 38.4px | 1 | 2.375rem (38px) |
| 2.6rem | 41.6px | 3 | 2.625rem (42px) |

Notes:

- **Regenerate before editing.** These are counts as of 2026-12-04; regenerate them with the
  inventory script in the appendix.
- **Look, don't just replace.** Where a value pairs with a neighbour (`padding: 0.35rem 0.7rem`),
  check the result still looks intentional.
  - The table is the default, not a straitjacket. Rounding 0.4rem to 8px instead of 6px is fine if
    it matches nearby spacing better. The user prefers 4px multiples where they don't change the
    look.
  - Several sub-4px rem values are borders or shadows in disguise; px is right for those anyway.
- **em:** only 15 uses, mostly `text-underline-offset` and letter-spacing on non-pixel fonts.
  Leave them, but no em padding or margins on pixel-font elements (11px × 0.5em = 5.5px).
- **Already on the grid:** values are mostly 0.25rem multiples already (0.5rem ×174, 0.75rem ×109,
  1rem ×114). The new values join that system; a `--space-*` token scale is optional, not required.

## Step 2: font sizes (non-pixel fonts)

Proportional text (Geist, Righteous, Lora) never lands on whole pixels, whatever its size, so this
doesn't affect crispness. It's for consistency with Step 1. **Default: nearest whole px**, keeping
today's look. 13px is `0.8125rem`; write font sizes in px or as a token if those rem values read
badly. **Ask the user** whether to collapse to even px only; that changes the look more.

| Now | = px | Count | Nearest whole px |
|---|---|---|---|
| 0.6rem | 9.6 | 2 | 10px |
| 0.64rem | 10.24 | 1 | 10px |
| 0.66rem | 10.56 | 1 | 11px |
| 0.68rem | 10.88 | 2 | 11px |
| 0.7rem | 11.2 | 5 | 11px |
| 0.72rem | 11.52 | 5 | 12px |
| 0.78rem | 12.48 | 11 | 12px |
| 0.8rem | 12.8 | 44 | 13px |
| 0.82rem | 13.12 | 6 | 13px |
| 0.85rem | 13.6 | 33 | 14px |
| 0.86rem | 13.76 | 2 | 14px |
| 0.88rem | 14.08 | 5 | 14px |
| 0.9rem | 14.4 | 12 | 14px |
| 0.92rem | 14.72 | 5 | 15px |
| 0.95rem | 15.2 | 2 | 15px |
| 1.02rem | 16.32 | 1 | 16px |
| 1.05rem | 16.8 | 10 | 17px |
| 1.1rem | 17.6 | 4 | 18px |
| 1.15rem | 18.4 | 3 | 18px |
| 1.2rem | 19.2 | 2 | 19px |
| 1.3rem | 20.8 | 5 | 21px |
| 1.35rem | 21.6 | 3 | 22px |
| 1.6rem | 25.6 | 2 | 26px |
| 1.8rem | 28.8 | 3 | 29px |
| 1.85rem | 29.6 | 1 | 30px |
| 2.2rem | 35.2 | 2 | 35px |
| 2.6rem | 41.6 | 2 | 42px |

Never touch the `--pixel-*` font-size tokens here.

## Step 3: structural fixes (rem normalization doesn't reach these)

Measured share of the 1,065 off-pixel runs (8 pages, 1280px, signed in as admin):

| Share | Cause | Where | Fix |
|---|---|---|---|
| **587 (55%)** | A glyph centred in a fixed 24px box: an odd-width glyph lands on .5. The note chip's `✎` isn't in Ari and falls back to monospace with a fractional width; `✓` isn't in Ari either. | `.anchor` (`src/components/transcript/transcript.module.scss`, `#`/`✓`, `StoryBlock.tsx`) and `.chip` (`src/components/transcript/commentary.module.scss`, `✎ n`, `CommentaryThread.tsx`). One of each per transcript line. | Make the box width match the glyph's parity, or left-align with whole-px padding. Replace ✎/✓ with glyphs Ari has, or an inline SVG. Drop the `letter-spacing: -3px` hack once the chip fits. |
| 223 (21%) | Flex gap 0.85rem = 13.6px | `.block` → `.blockBody` in `transcript.module.scss` | Step 1 |
| 65 (6%) | Padding: admin cards 1.15rem; nav links 0.45/0.7rem; search rows and filters 0.6rem | `admin.module.scss` `.card`, `navbar.module.scss` `.link`, `search`/`itemIndex`/`characterIndex` | Step 1 |
| 16 | Other flex gaps (0.35rem, 1.1rem) | `search.module.scss` control row and jump nav | Step 1 |
| 72 (7%) | Nav links follow the "Final Frontier" brand, whose Righteous text has a fractional width | `navbar.module.scss` `.brand` | Step 1 for link padding, **plus** give `.brand` a fixed px width (or put the links in a grid column with a fixed start) |
| 95 (9%) | `fr` columns split the container width into fractions. Card notes pinned right with `margin-left: auto` inherit the fraction. | `auto-grid` mixin in `src/styles/_mixins.scss` (`repeat(auto-fill, minmax($min, 1fr))`, used by `characterIndex`, `itemIndex`, `search`, `character`, `user`); `.cardNote` in `characterCard.module.scss`; `.cardType` in `itemIndex.module.scss` | Fixed px columns: `repeat(auto-fill, <px>)` with `justify-content` to place the leftover, or CSS `round()` on the track size. Other `fr` grids (admin, converter, home page) only matter where they hold pixel text; check with the audit. |
| 4 | `justify-content: space-between` hands out a fractional remainder | `src/components/pager.module.scss` | Gaps instead of space-between, or whole-px widths |
| 3 | Pixel text right after an icon or proportional text in the same line | `summary.pixel-label`, `actionChip` | Case by case: an icon of whole-px width, or a separate element |

**Not measured, but certain on odd window widths:** columns centred with `margin: 0 auto` sit at
half a pixel when the window width is odd, shifting all pixel text inside them. The test above ran
at 1280px (even), so it didn't show this. Affected:

- The `page-main` mixin (`_mixins.scss`, used about 14 times).
- 17 more `margin: 0 auto` rules: `page.module.scss` ×3, `archives`, `import` ×2, `stories`,
  `story-page` ×2, `mods`, `npcVoiceList`, `personaManager`, `converter`, `recordEditor`, `story` ×2,
  `portrait`, plus `_mixins.scss:224`.

Fix once in a mixin, for example:
`margin-left: max(0px, round(down, (100% - min(#{$width}, 100%)) / 2, 1px))`, keeping
`max-width`. CSS `round()` is supported in current Chrome and Firefox. Verify at an odd width
(1281px).

## Step 4: keep it from regressing

1. **A unit test** (vitest; the repo already has `npm test`) that scans every tracked
   `src/**/*.scss` and fails on:
   - any rem value where `value × 16` isn't an integer;
   - any rem value under 0.25rem (use px).

   It should list file:line for each offender. Put the rule in `CLAUDE.md`/`AGENTS.md`
   Conventions too: "lengths are whole px: rem in 0.125/0.25 steps, px under 4px".
2. **The off-pixel audit** (appendix) as a dev script under `scripts/`. Mention it in `CLAUDE.md`
   so UI work can run it. It needs the dev servers and a login.

## How to verify (read this, it cost a day to learn)

- **Don't judge crispness with Playwright's bundled `chromium_headless_shell`.** It snaps glyphs to
  whole pixels on its own, so fractional text looks perfect there. It is fine for measuring
  *positions*: the audit reads layout, not pixels. For how text actually looks, use:
  - **Chrome:**
    `flatpak run com.google.Chrome --headless=new --user-data-dir=<tmp> --screenshot=<file>
    --window-size=1280,400 --virtual-time-budget=4000 <url>`
    The Flatpak can only write under `~/.var/app/com.google.Chrome/`.
  - **LibreWolf:**
    `librewolf --headless --no-remote --profile <tmp-profile> --window-size=1280,400
    --screenshot <file> <url>`
- **Match the font family exactly.** In an audit, `/^ari/i` also matches **Arial**; use
  `/^["']?ari["']?(,|$)/i`.
- **Threshold:** treat |x − round(x)| under 0.05px as on-grid. Chromium lays out in 1/64px.
- **Coverage:** test at 1280, **1281** (odd), 979 and 390px, signed in as admin. Signed in, the
  navbar has more links. The dev login is in `final-frontier/.env.dev-login`; never echo it.
- **Baseline to beat:** 1,065 of 1,188 runs off-pixel on `/`, `/archives/ff2`,
  `/archives/ff2/fragile_beginnings`, `/characters`, `/items`, `/search?q=ship`, `/admin/users`
  and `/galaxy/sol` at 1280px. The target is 0, or a short list of known, accepted cases.

## Appendix A: inventory script (rem/em values)

Python standard library only. Run it from the ff-site root: `python3 inventory.py .`

```python
import re, subprocess, collections, sys
root = sys.argv[1]
files = [f for f in subprocess.run(['git', '-C', root, 'ls-files', 'src/*.scss'],
         capture_output=True, text=True).stdout.split() if '/prototype/' not in f]
num = re.compile(r'(?<![\w.-])(-?\d*\.?\d+)rem\b')
off = collections.Counter()
for f in files:
    for i, line in enumerate(open(f'{root}/{f}'), 1):
        code = line.split('//')[0]
        for m in num.finditer(code):
            v = float(m.group(1))
            if abs(v * 16 - round(v * 16)) > 1e-6:
                off[v] += 1
                print(f'{f}:{i}: {m.group(0)} = {v * 16:g}px    {code.strip()}')
print({f'{v:g}rem': n for v, n in sorted(off.items())})
```

## Appendix B: off-pixel audit (Playwright, layout only)

This needs the dev servers (ff-server :3000, ff-site :3001). It uses Playwright from any
`node_modules`. Point `executablePath` at a Playwright-cached Chromium if the bundled browser is
missing.

```js
// usage: node pixel-audit.mjs <width> <route>...   (logs in with final-frontier/.env.dev-login)
import { chromium } from 'playwright';
import fs from 'node:fs';
const env = Object.fromEntries(fs.readFileSync('/home/trey/Documents/final-frontier/.env.dev-login', 'utf8')
    .split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const [width, ...routes] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: +width, height: 900 } })).newPage();
await page.goto('http://localhost:3001/login');
await page.fill('input[type=text]', env.DEV_LOGIN_USER);
await page.fill('input[type=password]', env.DEV_LOGIN_PASSWORD);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
let total = 0, off = 0;
for (const route of routes) {
    await page.goto('http://localhost:3001' + route, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const res = await page.evaluate(() => {
        const rows = [];
        let n = 0;
        for (const el of document.body.querySelectorAll('*')) {
            if (!(el instanceof HTMLElement)) continue;
            if (!/^["']?ari["']?(,|$)/i.test(getComputedStyle(el).fontFamily)) continue;
            const text = [...el.childNodes].find((c) => c.nodeType === 3 && c.textContent.trim());
            if (!text) continue;
            const r = document.createRange();
            r.selectNodeContents(text);
            const rect = r.getClientRects()[0];
            if (!rect || !rect.width) continue;
            n++;
            const x = rect.left * devicePixelRatio;
            if (Math.abs(x - Math.round(x)) > 0.05) {
                const cls = el.className.toString().split(' ')[0].replace(/__\w+$/, '') || el.tagName.toLowerCase();
                rows.push(`${cls} x=${rect.left.toFixed(2)} "${text.textContent.trim().slice(0, 24)}"`);
            }
        }
        return { n, rows };
    });
    total += res.n;
    off += res.rows.length;
    console.log(`${route}: ${res.rows.length}/${res.n} off-pixel`);
    for (const row of [...new Set(res.rows)].slice(0, 8)) console.log('   ', row);
}
console.log(`TOTAL ${off}/${total} off-pixel`);
await browser.close();
```

To find *why* a run is off, walk up from it to the outermost ancestor whose content box starts at a
fractional x. Then check that ancestor's padding/border, its parent's gap or `justify-content`, a
content-sized sibling before it, `fr` grid tracks, or auto margins. That's how the Step 3 table was
built.
