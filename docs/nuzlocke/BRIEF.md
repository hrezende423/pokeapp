# Nuzlocke Tracker: feature brief

Status: **draft for owner approval** (2026-12-19). Mockup: `public/mockups/nuzlocke.html`. Design and data model: `docs/nuzlocke/DESIGN.md`. Spec rows: Notion "Pokémon App — PRD", domain Nuzlocke Tracker.

## Owner answers (2026-12-19)

- Scope: **all Gen 1–4 games**, built so each game is data, not code. Emerald is the first game fully curated and the acceptance game.
- Slices 1 to 4 are all wanted. Build order: 1 Encounters, 2 Run core, 3 Planning, 4 Heavy.
- Phone layout is **un-parked for this module only**. `feature/mobile-layout` stays untouched.
- Notion gap rows were added (Unlock gating, Area status board, Species coverage, Non-wild sources, Repel planner).

## Decisions needed before code

1. **Fifth global-selector exception.** A playthrough is one game; the global GENERATION selector would hide or mix its data. Proposal: the playthrough's game is its scope (seeded from the app selection at creation, then independent, one-way), the same shape as Team Matchup's game selector. CLAUDE.md allows exactly four exceptions, so this needs your yes and a line in the root CLAUDE.md.
2. **Root CLAUDE.md edits** once approved: the fifth exception above, and "phone layout un-parked for `src/modules/nuzlocke/`".
3. **Soul Link** needs a data decision (two paired runs in one document or two linked documents). Slice 4; decide then.

## Slices

| Slice | Features | Notion rows |
|---|---|---|
| 1 Encounters | Unlock gating, Area status board, Species coverage, Non-wild sources, Route encounter log | 4 new + Route encounter log |
| 2 Run core | Create playthrough, Rulesets and presets, Dupes Clause checker, Death logging + Graveyard, Run dashboard, Link Collection entry | existing Must rows |
| 3 Planning | Repel trick planner, Time/swarm/radar, Route map overlay, Manual override | Repel (new), 3 existing |
| 4 Heavy | Level-cap tracker, Pre-battle prep, Soul Link | existing |

Slices 1 and 2 are one release train: a log without rules is not a Nuzlocke. Slice 1 ships behind the nav entry even if slice 2 is not done; the first-encounter rule is the only rule it enforces.

## Slice 1: Goal / Where / Data / States

```
Goal:       log a Nuzlocke run area by area on a phone, see what is still catchable
            and what a missing rod or Surf is hiding.
Where:      new nav group "Nuzlocke": Run, Areas, Species (+ Unlocks sheet).
            Regions: data-layout = counts, tabs, scroll, sheet, inputs, nav.
Data:       public/data/encounters/<game>.json (method, chance, level range,
            conditions) + a NEW curated file per game: area order, method->unlock
            map, non-wild tags (see DESIGN.md). Species names and evolution lines
            through the scoped lists in dex/entrySources.ts and chainForGeneration.
States:     no run yet (empty, one CTA); area with no encounters; every method
            locked; offline (everything works after first load); document newer
            than the app (store flags it).
Not doing:  randomizer seeds, stream overlay, level cap, Soul Link (slice 4),
            auto-detecting unlocks, Gen 5+ games, cloud sync of the run
            (document is sync:false in slice 1).
Done when:  see below.
Stop at:    npm run check -- --since <base>, verify:nuzlocke green, ~20 attempt cap.
Risk:       logic + UI; data accuracy (curated file). Owner approves the curated
            Emerald file before merge.
```

### Done when (slice 1, each asserted in `verify-nuzlocke` where browser-free)

1. Route 104 walk shows Poochyena 4–5 40%, Marill 4–5 20%, Wurmple 4 20%, Taillow 4–5 10%, Wingull 3–5 10%, equal to `emerald.json`.
2. With Old Rod off, the Old Rod group shows its lock; ticking it in Unlocks opens it in all 44 areas at once, without reload.
3. Tap Taillow, Save: Route 104 reads Caught, Species shows Taillow Caught, Run counts update. Two taps from the area screen.
4. With a Wurmple-line catch logged elsewhere, Wurmple on Route 104 shows the dupes note and Species lists it under Blocked.
5. Areas board sections (Open now, Waiting on an unlock, Done) match a fixture run, counts included.
6. Reload and airplane mode: the run is intact and the flow works.
7. At 390 px wide `?layout=1` shows no clipped region; accent appears at most twice per screen; no badge, no shadow.

## Slice 2 to 4: Done when (outline, expanded when each starts)

- **Slice 2:** a preset sets the right toggles; a rule change is applied retroactively to the status of existing events; a death moves a Pokémon to the Graveyard and, with Revive ban on, cannot be undone from the party; a Collection entry can be linked to a playthrough.
- **Slice 3:** Repel planner reproduces the mockup example (Route 119 surf, lead 31 isolates Tentacool); "By species" returns the lead level, or the reason it cannot isolate; time-of-day/swarm rows appear per game generation; map overlay and manual override per Notion rows.
- **Slice 4:** a full Emerald run can be logged end to end offline on a phone (the PRD's own bar).

## Files to touch (slice 1)

New:
- `src/modules/nuzlocke/`: `CLAUDE.md`, `model.ts`, `nuzlockeStore.ts`, `rules.ts`, `areas.ts`, `unlocks.ts`, `dupes.ts`, `coverage.ts`, `pages.ts`, `NuzlockeLazy.tsx`, `RunHome.tsx`, `AreasBoard.tsx`, `AreaDetail.tsx`, `LogSheet.tsx`, `SpeciesCoverage.tsx`, `UnlocksSheet.tsx`, `nuzlocke.css`
- ~~curated Emerald file~~ **done 2026-12-19**: curated types `nuzlocke-areas` (81 areas) and `nuzlocke-unlocks` (8 unlocks) under `scripts/curated/`, output `public/data/curated/nuzlocke-*.json`
- `scripts/verify-nuzlocke.mjs` (+ `verify:nuzlocke` in package.json)
- `docs/fixtures/nuzlocke-run.json` (a sample run for the suite)

Edited:
- `scripts/lib/suiteMap.mjs`: add `['src/modules/nuzlocke/', ['nuzlocke','collection']]`, `['public/mockups/nuzlocke', ['nuzlocke']]`, `['src/data/curated/nuzlocke', ['nuzlocke','curated']]`
- nav registration (where `FRONTIER_PAGES` is consumed) to add the Nuzlocke group
- root `CLAUDE.md` (after your approval), `docs/PROGRESS.md` (one line per merged slice)

Not touched: any signed-off screen (Team Display, Coverage panel, Build Form), Trainer Dex, the Collection schema (slice 2 links through a table owned by this module).

## Risks and verifications (do not guess)

| Item | Why | Source to check |
|---|---|---|
| Repel rule | Mockup assumes wild level below the lead's level is blocked, lead = first healthy, non-egg Pokémon | pret `pokeemerald` wild encounter code; `pokered`, `pokecrystal`, `pokeplatinum` for the other gens |
| Unlock map | Which item/HM opens `surf`, `old-rod`, `good-rod`, `super-rod`, `rock-smash`, `devon-scope`, `wailmer-pail`, `seaweed` per game | Bulbapedia, per game |
| Area order | Encounter data has no progression order | Bulbapedia walkthrough, per game |
| Post-game gates in the dump | Littleroot's Johto starters need the regional Pokédex complete; Rustboro's Seedot trade needs a Ralts (both verified on Bulbapedia). The dump does not carry these gates | Curated `gate` field, added with the first-encounter rules |
| Feebas tile fishing | `feebas-tile-fishing` needs a rod and the right tile; not mapped to an unlock yet | Bulbapedia Feebas page |
| First-encounter edge cases | Fishing before walking, Feebas tiles, roamers, Safari Zone | Owner decision per rule toggle |
| Gen 1–2 | No Surf/rod split like Gen 3; time of day in Gen 2 | Per-game curated file |

## Review

Preview link, then one batched review with regions named from `?layout=1`. Mockup notes the same way: numbered list per screen (1 to 10).
