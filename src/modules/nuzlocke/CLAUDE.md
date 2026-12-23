# Nuzlocke Tracker module

Rules only; the reasons are in `docs/nuzlocke/BRIEF.md` and `docs/nuzlocke/DESIGN.md`. The root `CLAUDE.md` still applies.
Suite: `npm run verify:nuzlocke` (browser-free first, then one browser pass).

- **A run is an append-only event log.** State is a projection (`areaState`, `speciesStatus`, `boardSections`). Never store derived state in the document.
- **The playthrough's game is this module's scope**, not the global GENERATION selector (the fifth exception, once approved in the root CLAUDE.md; it is seeded from the app selection at creation, then independent, one-way). Until that line exists, ask before changing scope behaviour.
- **Core files import no React and no storage.** `model`, `rules`, `areas`, `unlocks`, `dupes`, `coverage`, `repel` are pure and run in Node.
- **Species and evolution lines come from the scoped dex lists and `chainForGeneration`.** No new index, no raw bundle query. The Dupes clause must not leak later evolutions into an earlier game.
- **The encounter dump is never edited.** Progression order, the method-to-unlock map and area merging live in the curated types `nuzlocke-areas` and `nuzlocke-unlocks` (`scripts/curated/`, output `public/data/curated/`). Every record cites its source; unverified ones say `verified: false`.
- **Every logged encounter spends its area** (wild, gift, fossil, static, trade, egg; owner, 2026-12-23). Only the starter is exempt: the run's first encounter when it is a gift, while `exemptGiftsTradesStarter` (key kept, label "The starter is exempt") is on.
- **Areas are curated keys**, not location ids; one area can merge several location areas.
- **`nuzlockeStore.ts` is imported eagerly** (from `pages.ts`) so the account menu's export/import finds the document. Screens and the encounter loader stay lazy. `verify:infra` asserts the entry chunk does not carry encounter JSON.
- **Document:** key `pokeapp:nuzlocke:v1`, name `nuzlocke`, never renamed. Forward-only migrations with a literal fixture each. `sync: false` until the owner asks.
- **Status is text, never a badge.** Caught/Open/Locked/Dupe/Dead are coloured or muted text. `--accent` only on the active nav item and the selected tab, at most 2 per screen. No `box-shadow`.
- **Phone first (un-parked for this module only, 2026-12-19).** 390 px is the reference; the desktop pane appears from 900 px. Do not touch `feature/mobile-layout`.
- **One page per area: every encounter method is listed on the same scroll, grouped by method (no method tabs).** Locked groups stay visible with the item they need; their rows are muted and not tappable.
- **Do not guess game mechanics.** The Repel rule, unlock items and area order are verified against pret/Bulbapedia per game before they go in a curated file. Mark unverified entries `"verified": false` and keep them out of the done-when checks.
- Layout: named grid areas, `data-layout` on every container (`counts`, `tabs`, `scroll`, `sheet`, `inputs`, `nav`, `list`, `detail`), a `ScrollArea` in the module root, no raw px gaps below 8 px.
- Slice 4 (Soul Link, level cap, pre-battle prep) is not started; do not add placeholders for it.
