# The pixel font

The site's pixel face (`--font-pixel`: labels, nav, chips, table headers) is **Ari-W9500**,
adopted 2026-12-04 in place of Silkscreen. This page records what was tried, what a pixel font
needs here, and how to swap it for another.

## What a pixel font needs on this site

A pixel font is only crisp when two things hold:

1. **Its size is a whole multiple of its pixel.** A font whose pixel is 1/N em is crisp at
   N px, 2N px, 3N px... and nowhere else. "8pt" advice is from 72-dpi tools; in CSS, 8pt is
   10.67px.
2. **Each run of text starts on a whole screen pixel.** Browsers snap text vertically but not
   horizontally (measured in Chrome and LibreWolf, Linux/KDE, `devicePixelRatio` 1). Ari at 11px
   starting at x = 11.2 renders 79% grey. That is what the whole-pixel layout rules are for: see
   "Lengths" in `CLAUDE.md`, `src/styles/pixelGrid.test.ts` and `scripts/pixel-audit.mjs`.

Glyph coverage matters too. A character the font lacks (Ari has no `✎ ✓ ⌁ ⚠ ★ ▲ ⇄ ⚔ ◈ ✦`) is
drawn by a fallback font at a fractional width, and every glyph after it lands on a fraction.
Such glyphs go in a `.pixel-glyph` box (`globals.scss`), or are drawn as SVG by `PixelIcon`.

## Fonts tried (2026-12-04)

Sizes are the CSS sizes where the font is crisp, with the cap height they give.
The zips are in `~/Downloads` on the user's desktop (except Silkscreen, from Google Fonts).

| Font | Pixel | Crisp at | Caps | License | Verdict |
|---|---|---|---|---|---|
| **Ari-W9500** (`ari_w9500.zip`) | 1/11 em | 11, 22, 33px | 9px at 11px | OFL 1.1 (in its name table; `src/assets/fonts/ari-w9500/OFL.txt`) | **Adopted.** Six cuts: Regular, Bold, Display (the family's Black, 900), each also Condensed. Zander's favourite was Display; the user wanted the thinner weights for most text, so Display is only the old 16px tier (nav, breadcrumbs, `.pixel-label`). |
| Silkscreen (Google Fonts) | 1/8 em | 8, 16, 24px | 5px at 8px | OFL | The old face. Too small at 8px, and the site used it at 8.8 to 12.8px, off its grid almost everywhere. At 16px the signed-in navbar overflowed at 1280px. |
| Pixellari (`pixellari.zip`) | 1/16 em | 16, 32px | 11px at 16px | none found in the zip | Rejected by the user: they didn't want to be stuck at 16px. A trial swap was built and removed. |
| Digital Disco and Digital Disco Thin (`digital_disco.zip`) | 1/16 em | 16, 32px | 10px at 16px | none found | Measured only. |
| Grape Soda (`grapesoda_2.zip`) | 1/16 em | 16, 32px | 9px at 16px | none found | Measured only. |
| CutePixel (`cutepixel.zip`) | 1/16 em | 16, 32px | 8px at 16px | none found | Measured only. |

Only Ari carries a license. Any other font needs one checked before it ships.

## Swapping it for another font

1. Put the font files and license under `src/assets/fonts/<name>/` and load them with
   `next/font/local` in `src/app/layout.tsx`. Point `--font-pixel` (and `--font-pixel-condensed`,
   if the font has a condensed cut) at it in `src/styles/_tokens.scss`. Check
   `next/font/local`'s limits: it can't set font-stretch per file.
2. Set the size tokens in `_tokens.scss` to the font's grid: `--pixel-sm` and `--pixel-md`
   (one font pixel = 1 CSS px is easiest to reason about), `--pixel-lg` (twice that) and
   `--pixel-heavy` (the weight used for the bolder tier). Keep `--pixel-track` at 0 or whole px.
3. **Check every place sized for Ari's 11px:**
   - `PixelIcon` draws one CSS px per Ari pixel. Its icons are sized so they centre on whole
     pixels in their boxes: the 8px pencil beside 8px Display digits in the note chip
     (`commentary.module.scss` `.chip`), and the 9px check beside Ari's 9px `#` in the line
     anchors (`.anchor` in `transcript.module.scss` and `story.module.scss`, which add 1px of
     padding because the glyphs are odd-width).
   - The chip's two-digit case switches to Regular digits (6px) to fit 22px.
   - Run the audit (below), which finds runs that start off the grid.
4. Measure the new font's glyph widths and coverage from its files (fontTools: `getBestCmap()`
   and `hmtx`), not with a canvas in the browser: a canvas measures the fallback font for missing
   glyphs, so it can report a glyph as present.
5. Judge crispness in a real browser, not Playwright's bundled `chromium_headless_shell` (it snaps
   glyphs on its own and hides blur):
   `librewolf --headless --no-remote --profile <tmp> --window-size=1281,700 --screenshot <png> <url>`,
   or Flatpak Chrome with `--headless=new --screenshot` (it can only write under
   `~/.var/app/com.google.Chrome/`). Crisp pixel text has exactly two colours, text and background.

## The audit

`scripts/pixel-audit.mjs` lists every run of Ari text with a character that starts on a fractional
x, and says why (an ancestor's fractional position, or the glyph before it). It needs the dev
servers and Playwright; see its header. Check 1280, 1281 (odd), 979 and 390px, signed in.

Known, accepted cases (2026-12-05): the season strips on `/archives` (their flex shares animate
on hover) and the quote teasers on character pages (rows grow to fit their quotes). Both split the
width by content, which CSS can't round.
