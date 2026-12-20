# Nuzlocke Tracker: design and data model

Read with `docs/nuzlocke/BRIEF.md`. Pattern precedent: the Battle Frontier Challenge Tracker (`src/modules/battle-frontier/tracker/`: pure model, versioned document, lazy screens, `frontier-tracker` suite).

## Principles

- **A run is an event log.** The document stores what happened; screens read projections. Rules re-evaluate over the log, so changing a toggle never loses data (CQRS/ES note in the PRD).
- **Pure core, browser-free.** `model.ts`, `rules.ts`, `areas.ts`, `unlocks.ts`, `dupes.ts`, `coverage.ts` import no React and no storage. `verify-nuzlocke` runs them in Node.
- **Reuse, never re-index.** Species lists and names come from `dex/entrySources.ts`; evolution lines from `chainForGeneration`. No fresh index over the encounter bundle.
- **Game, not generation, is the run's scope** (pending decision 1 in the brief). Everything shown is for the playthrough's game.
- **Lazy.** Nothing here imports the encounter loader eagerly; screens load on first open. Only `nuzlockeStore.ts` is eager so the account menu's export/import finds the document.

## Document (`nuzlockeStore.ts`)

```ts
defineDocument<NuzlockeDoc>({
  name: 'nuzlocke',
  key: 'pokeapp:nuzlocke:v1',
  version: 1,
  migrations: {},
  empty: { schemaVersion: 1, activeId: null, runs: [] },
  merge, sync: false,   // slice 1: local only
})
```

```ts
interface Run {
  id: string
  name: string
  game: string                 // version id, e.g. 'emerald'
  createdAt: string            // ISO
  status: 'ongoing' | 'failed' | 'completed'
  rules: RuleSet
  unlocks: string[]            // unlock ids ticked: 'old-rod', 'surf', ...
  events: RunEvent[]           // append-only
}

type RunEvent =
  | { id: string; at: string; type: 'encounter'; area: string; outcome: 'caught' | 'failed' | 'fled' | 'skipped';
      speciesId?: number; level?: number; method?: string; nickname?: string; source?: 'wild' | 'gift' | 'static' | 'trade' | 'fossil' | 'egg' | 'roamer' }
  | { id: string; at: string; type: 'death'; ref: string /* caught event id */; area: string; cause?: string; photo?: string }
  | { id: string; at: string; type: 'badge'; n: number }
  | { id: string; at: string; type: 'party'; ref: string; slot: 'party' | 'box' }
```

`area` is the **curated area key** (stable slug), not a location id: one area can merge several `location_area_id`s.

Slice 2 adds `collectionRef?: string` to caught events (link table owned here, Collection untouched). Photos are stored as small data URLs in a separate document key if they grow; decide in slice 2.

## Rules (`rules.ts`)

```ts
interface RuleSet {
  firstEncounterPerArea: boolean   // always true in presets; kept as a toggle for variants
  dupesClause: boolean
  shinyClause: boolean
  reviveBan: boolean
  exemptGiftsTradesStarter: boolean
  encounterMethodClause: boolean   // one first encounter per method per area
  levelCap: boolean                // slice 4
  nicknameRequired: boolean
}
export const PRESETS: Record<'standard'|'wedlocke'|'soulLink'|'egglocke'|'monotype'|'randomlocke', RuleSet>
```

Presets only pre-select toggles. Variant-specific screens (Soul Link pairs, Monotype type pick) are slice 4.

## Curated data (done for Emerald, 2026-12-19)

The encounter dump is vanilla PokéAPI data: no progression order, no unlock requirements. Two curated types follow `scripts/curated/CLAUDE.md` (schema + `data/*.json`, built by `npm run build:curated`, checked by `verify:curated`, output committed):

- `nuzlocke-areas` (`public/data/curated/nuzlocke-areas.json`): one record per area, `generations."3".emerald = { order, name, kind, locationIds, source, verified, hiddenReason? }`. `locationIds` are the encounter dump's ids merged into the area. Order follows Bulbapedia's Emerald walkthrough parts. Emerald: 81 areas, every dump location covered exactly once.
- `nuzlocke-unlocks` (`public/data/curated/nuzlocke-unlocks.json`): one record per unlock, `{ label, group, methods, requires, where, source, verified }`. Emerald: Old Rod, Good Rod, Super Rod, Surf, Rock Smash, Devon Scope, Wailmer Pail, Dive (opens `seaweed`).

Every method in the dump is either `walk`, mapped by an unlock above, or a **source kind** that is never gated (`gift`, `static`, `npc-trade`, `gift-egg`, `roaming-*`). Source kinds are a constant in `unlocks.ts`, not curated. Not yet mapped: `feebas-tile-fishing` (rod plus tile) and `colosseum-bonus-disc-jpn` (hidden area).

Unverified entries (`verified: false`): Artisan Cave, Mirage Island and Roaming Hoenn, placed last because the walkthrough part list does not cover them. Order is exact between parts and follows the walkthrough listing inside a part.

Still to add to the areas data when the first-encounter rules are built: per-area `gate` for post-game or conditional sources (for example the Littleroot Johto starters need the regional Pokédex complete).

## Projections (pure)

| Function | Input | Output |
|---|---|---|
| `areaState(run, areaKey)` | events | `open` / `caught` / `failed` / `fled` / `skipped` / `giftTaken` |
| `areaMethods(run, area)` | rows + unlocks | per method: rows and `locked: unlockId \| null` |
| `boardSections(run, areas)` | areaState + areaMethods | `open[]`, `waiting[]`, `done[]` |
| `speciesStatus(run, speciesId)` | events + rules + rows | `caught` / `dead` / `blocked(reason)` / `available(where[])` / `locked(unlockId)` |
| `dupeBlock(run, speciesId)` | events + `chainForGeneration` | the caught line member, or null |
| `repel(rows, lead)` | rows of one area+method | appears[] / blocked[] with level ranges |
| `isolate(rows, speciesId)` | same | `{ lead }` or `{ cannot: speciesIds[] }` |

`waiting` = the first encounter is done or impossible now, but a locked method still has species. `open` = first encounter available and at least one unlocked method has rows.

## Repel planner

Pure over encounter rows. Level range of a species at a method is the union of its rows' `level_min`..`level_max`. With a lead level L, a species can appear if `level_max >= L` (the rule that wild level below the lead is blocked; to verify per game, see brief). Rows are not re-weighted by chance in v1; the screen shows range only. `isolate` finds the smallest L that leaves exactly the target; if another species' max is at or above the target's max, it returns the overlapping species as the reason.

## Screens (mockup → component)

| Mockup | Component | Notes |
|---|---|---|
| 1 Run home | `RunHome` | counts, tabs Party/Box/Graveyard, next up, unlocks link |
| 2 Areas board | `AreasBoard` | sections from `boardSections`; search over curated names |
| 3 Area detail | `AreaDetail` | outcome row, all methods on ONE page, grouped by method with a header each (lock + needed item when locked), unlocked rows tap to log; no method tabs |
| 4 Log sheet | `LogSheet` | bottom sheet; level default = range low end; dupes check before save |
| 5 Species | `SpeciesCoverage` | tabs Available/Caught/Dead/Blocked |
| 6 Repel | `RepelPlanner` (slice 3) | by lead level / by species |
| 7 Unlocks | `UnlocksSheet` | counts computed from curated map + rows |
| 8 New run | `NewRun` | presets then toggles |
| 9 Death log | `DeathLog` (slice 2) | pre-filled area |
| 10 Desktop | `AreaDetail` at ≥ 900 px | list + species-by-method matrix |

Design rules that apply (from CLAUDE.md): tokens only; no `box-shadow`; no badges or chips (status is text); `--accent` only on the active nav item and the selected tab, at most 2 per screen; hairline-band rows carry no row gap; layout by named grid areas with `data-layout`; a `ScrollArea` in every module root; Tabler icons 1.5 px. Read `design-system/components/<name>.md` for each component used, and `design-system/MODULE-PATTERNS.md`, before writing the module.

## Tests (`scripts/verify-nuzlocke.mjs`, browser-free first)

1. Route 104 rows equal the brief's numbers, read from the real `emerald.json`.
2. `areaMethods` locks and unlocks by `unlocks`; ticking `old-rod` flips all 44 areas.
3. `areaState` and `boardSections` over `docs/fixtures/nuzlocke-run.json` with literal expected sections and counts.
4. `dupeBlock`: Wurmple blocked after a Silcoon/Beautifly line catch; not blocked when the rule is off; Gen 4 selection must not leak Sneasler (use `chainForGeneration`).
5. `repel`/`isolate`: Route 119 surf lead 31 gives Tentacool only; lead 25 gives all three; target Pelipper returns the overlap reason.
6. Curated files: every dump location covered exactly once, orders unique per game, every method either `walk`, mapped by an unlock, or a source kind, every record has a source.
7. Store: migration fixture slot ready (`verify:store` pattern), export/import round trip.
8. Browser pass (system Chrome, own port via `scripts/lib/devServer.mjs`): 390 px viewport, log Taillow in two taps, reload, offline, `?layout=1` no clipped region.

## Build order (slice 1)

1. Curated Emerald file + builder + suite (data first; the screens are only as right as this).
2. `model.ts`, `rules.ts`, `areas.ts`, `unlocks.ts`, `dupes.ts`, `coverage.ts` + suite sections 1–5.
3. `nuzlockeStore.ts`, `pages.ts`, empty-state screen, nav entry.
4. `AreasBoard`, `AreaDetail`, `LogSheet`.
5. `SpeciesCoverage`, `UnlocksSheet`, `RunHome`.
6. Browser pass, `npm run check -- --since <base>`, preview link, batched review.

One branch: `feature/nuzlocke-encounters`. Slices 2 to 4 each get their own branch.
