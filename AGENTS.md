<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Final Frontier — Web Frontend

Next.js lore archive and authoring UI for a sci-fi TTRPG campaign, consuming the
`ff-server` Express/Prisma API.

## Environment

- **Node 22 via nvm** (system node is 18): `nvm use` before any npm or next command.
- ff-server on **:3000**, this app on **:3001** (`npm run dev` in each).
  `NEXT_PUBLIC_API_URL` points at the API (`.env.example`).
- Production builds use `distDir` `.next-build`, so `npm run build` can't corrupt a running
  dev server.
- Versions come from git tags: `[minor]` or `[major]` in a PR's title or description cuts
  that release on merge, otherwise a patch (`docs/versioning.md`).

## Workspace

- `ff-server/` is a symlink to the live API repo: commit its changes with `git -C ff-server`.
  `ff-site-old/` (the legacy React site) is reference only. Symlinks are gitignored and
  excluded from tsconfig: never import from them.
- Requirements: `ff-server/FF design document.md` (FR-AUTH-4's display name was dropped on
  purpose: usernames are fixed and there is no display name). The data model is ff-server's Prisma
  schema; `src/lib/types.ts` mirrors it.
- `archive-to-markdown/` is the episode and story import pipeline; read its README first.
- `task.md` is a stale prompt from the space-builder port.

## Architecture

- **Production** (self-hosted; `ff-server/docs/deploying.md`): one origin
  whose proxy sends `/api/` to ff-server, so this app's own route handlers live under
  **`/site/`**, never `/api/`. Standalone output with `images.unoptimized` (pixel art;
  resizing would blur it). Server code reads `API_URL` at runtime, browser code
  `NEXT_PUBLIC_API_URL` (`src/lib/api.ts`). A merge to `main` deploys.
- **Auth**: the ff-server JWT lives in the httpOnly cookie `ff_token`, set by `/site/auth/*`.
  Server components use `getSessionUser()` / `getToken()` (`src/lib/auth.ts`); client
  components use `useSession()` and the proxy `/site/ff/[...path]`. Browser JS never sees
  the token. Password changes go through `/site/auth/password`, which swaps in the fresh
  token. `PasswordChangeGate` pins `mustChangePassword` users to `/account`. Admin pages
  each call `requireAdmin()` rather than trusting the layout.
- **API calls** go through `src/lib/api.ts` (unwraps the `{status, data|message}`
  envelope; `apiPaged` for paginated endpoints).
- **Record editing is schema-driven**: add fields to `EDITOR_SCHEMAS`
  (`src/lib/editor/schemas.ts`), not per-page forms.
- **User rich text** is ff-server-sanitized HTML: render with `RichText`, never as a text
  node; editors decode it (`decodeEntities` in `src/lib/html.ts`).
- **GUY dates** (`src/lib/guy-time.ts`) and **slugs** (`src/lib/slug.ts`) have identical
  copies in ff-server; change both.
- **Character colors**: always resolve with `characterColor(name, color, mode, colorLight)`
  (`src/lib/characterColors.ts`), looked up by the character's own name, never a persona's.
  `color` is dark mode; `colorLight` an optional override.
- **Avatars** upload as a `data:` URL in the record's `image` field (`src/lib/avatarUpload.ts`;
  PNG, 14x14, 16 KB); `imageSrc` routes stored paths through `/site/ff`.
- **Archive and imports**: the `/import` page is story-only and open to any member;
  episodes are imported by admins at `/admin/episodes`, which updates existing episodes in
  place. Committing markdown never changes the live archive: episodes must be imported on
  prod. `api-import.py --replace` deletes the episode first, taking its commentary with it.
  Story pictures live on booru.vortox.space, never in the DB.
- **Story voices are personas**: a line or segment is voiced by a character, a character
  as one of its personas, or an NPC persona (`storyVoice` in `src/lib/stories.ts`). The
  reader's `speaker`/`npcVoice`/`npc` come from `slimLine`, derived from the persona. NPC
  quotes never link; voices change from the line's action rail, never by clicking the quote.
  Every NPC quote must be named before upload. `src/lib/voiceOptions.ts` builds
  the voice pickers.
- **Story segments** concatenate verbatim to the line's `text`; search and scan use `text`.
- **Reconstructed episodes** (`Episode.reconstructed`, FF1 episode_no -3..0) show as
  R1..Rn (`episodeNumberLabel`) and never count as a first appearance.
- **Admin charts** (`BarChart`): hide the screen-reader table with a wrapper; `srOnly` on
  a `<table>` ignores the 1px height.
- **Views** (`recordView`, `src/lib/views.ts`) are counted from `after()`; counts only,
  never who read what.
- **Galaxy map** (`/galaxy`, `src/components/galaxy/`; API in ff-server `src/galaxy/`):
  - The address is the state: `readAddress` / `addressUrl` in `data.ts`; entering or
    leaving a system pushes history, other picks replace it.
  - `data.ts`: frame math, regions, designations (`designate`; rules in the workspace's
    `wiki/reports/astronomical-designations.md`), reference scales and physics. Its key
    lists must match ff-server's `galaxy.validation.ts`. Rules duplicated server-side,
    kept in step: `satelliteRange` = `checkClearance`, `pairZoneLimits` = `checkPairZone`.
  - `store.ts`: places stay in step with ff-server through `/site/ff/galaxy`. The edit
    panel sends nothing until Save, and unsaved edits confirm before being discarded.
  - Members never type raw numbers: sizes and orbits are picked against reference bodies,
    and every default goes through `vary` so new bodies don't all match the references.
  - `GalaxyScene.tsx` (three.js, DOM markers on top) draws a frame only when `dirty` or the
    camera moved; anything that changes the picture without a React render must set
    `dirty`.
  - `SystemView.tsx` drives orbits by writing SVG `transform` attributes from a ref clock,
    and uses gradients rather than filters. CSS transforms or `will-change` on moving
    parts once ran the browser to 28 GB; filters repaint every frame.
  - No WebGL: `public/galaxy/still.webp`, regenerated from the dev-only `/galaxy/still`
    page, then `node scripts/untag-image.mjs` (images under `public/galaxy/` stay
    untagged so they color-match the SVG over them). The accretion disk is
    `scripts/paint-accretion-disk.mjs`'s output.
  - Not built yet: seeding the map from the wiki.
- **Portrait creator** (`/portraits`, `src/lib/portrait/`):
  - Sprites are Starbound game and mod assets: never in git, never under `public/`. ff-server
    serves them to signed-in members through `/site/portrait-bundle/[...path]`.
  - `scripts/portrait-extract/extract.py` and the browser port in
    `src/lib/portrait/extract/` must change together; `parity.test.ts` (needs
    `STARBOUND_DIR`) compares them.
  - Sprites decode with `png.ts`, never a canvas, which alters exact colors.
  - Style layers and `ffClothingFit` are our extensions to `.species` files; keep
    `docs/portrait-species-extensions.md` in step with `species.ts`. Read a species through
    `speciesFor`. `merge.ts` works out load order itself; `mod.json`'s `order` is ignored.
    Hide a race with `hidden: true` (deleting its entry makes it reappear uncategorised).
    Recipes are `v: 2`; `upgradeRecipe` reads v1 wherever a recipe comes in.
  - Tests use made-up mods: `npx vitest run src/lib/portrait` and
    `python3 -m unittest discover scripts/portrait-extract`.

## Conventions

- **No MUI, no Tailwind, no component frameworks.** SCSS Modules and the design tokens in
  `src/styles/_tokens.scss`. Art direction: retro sci-fi × indie-web Neocities.
- Theming: `data-theme` on `<html>`, persisted in localStorage `colorMode`. Every color is a
  CSS custom property. Season tokens (`--ff1`…, `--vm`) are for that season only; gold
  highlights use `--gold` / `--gold-2`.
- 4-space indent, single quotes.
- In JSX, text after a closing tag on the same line loses its space in this build: write
  `</code>{' '}turns`.
- API-backed index pages need `export const dynamic = 'force-dynamic'`, or they prerender
  against a dead API at build time.
- Separate items in site text with words, punctuation, separate elements or typography
  ("21 of 24 episodes, 1,497 messages"). The middle dot `·` and lookalike separator glyphs
  (`⭑`, `•`, `∙`, `|`, `/` as a divider) are banned, even where older code uses `⭑`.
- Comments follow the workspace rule: only what naming can't say (units, nulls,
  invariants, cross-file coupling, a reason that keeps a choice from being undone), one
  line where possible, no decision history and no narration of the code.

## Data and testing

- Transcripts' source of truth is the hand-edited markdown in `archive-to-markdown/md/`,
  imported with `md-to-api.py` (FF4 status: `archive-to-markdown/notes/HANDOFF-ff4-editorial.md`).
  The dev DB is an import target: re-import an episode freely, but check for user-authored
  data (commentary, persona stamps) first, since deleting an episode cascades it away.
  Never run `npm run seed` casually: it wipes user-authored content.
- Dev logins: username = player name, password = the default in
  `ff-server/src/user/default-password.ts`. Skip the forced change with
  `UPDATE "User" SET "mustChangePassword" = false;`.
- Verify UI changes with headless Playwright from the session scratchpad (`npm i playwright`
  there; chromium is cached). `.pixel-label` text renders uppercase: compare `innerText`
  case-insensitively.
