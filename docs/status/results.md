# Results: previous / next arrows on Poképedia detail pages, 2026-12-25

Branch `feature/detail-prev-next`, from `main`. Owner's request; no mockup (no new screen).

| Area | Change |
|---|---|
| Pages | Move, Ability, Item, Berry, Breeding (egg group), Trainer. Not the species page (has its own), not the Naturedex. |
| Placement | Inline after the back link in `.pokedex-back-row`, 18px Tabler chevrons, ghost buttons; the row's height is unchanged (26.09px with and without). |
| Logic | `DexPageShell` (`stepLabel` turns the arrows on, `stepSort` mirrors a table's `initialSort`); stepping is `setSelectedId`, so each step is a back-stack entry, as on the species page. |
| Suite | `verify:dexes` "DETAIL PAGES": next/prev against the list's row order on all six, prev disabled at the first entry, row height, none on the Naturedex. |

Assumptions:
- **"The list" = the list as filtered, in its opening order.** A table header sort is the table's own state and is gone once the detail opens (the list comes back in its default order too), so the arrows walk the default order: name for the Movedex, # for the Abilitydex, the shipped order elsewhere.
- An entry the filters hide (opened from the global search) walks the whole scoped list.

# Results: Frontier set table, IV slider + Lv. 50 / Open toggle, final stats only, 2026-12-18
# Results: Pokédex BST range + Rarity drop-down; no link underlines, 2026-12-18

Branch `feature/frontier-iv-slider`, from `main`. Owner's request; no mockup.

| Area | Change |
|---|---|
| Columns | Set · Pokémon · Item · four Moves · Nature · HP Atk Def SpA SpD Spe (final stats). Base stats and EVs dropped; one header row. |
| IV slider | 0–31, the shared Build Form slider (`RangeSlider`), its tokens set from semantic ones (fill is `--color-border-strong`, not the accent). Seeded 31 in the Sets view, the trainer's own IVs in a pool. |
| Level toggle | Lv. 50 / Open Lv. recomputes the stats; it never filters the sets. |
| Sideways scroll | The list view turns on the shell ScrollArea's `horizontal` axis (as the Pokédex list), so the drawn bar sits in the frame; the table has no scroller of its own. Layout state moved up to `SetsTrainersPage` for that. |
| Suite | `verify:frontier-reference`: header, set #0 at IV 0 (121/35/38/66/35/31) and at Open (264/96/105/159/96/86) by hand, 882 rows under Open, the sideways bar in view at 1000px, none in grid. |

Assumptions:
- **Open Level is shown at Level 100.** In game it is the player's highest level, never below 60 (`GetFrontierEnemyMonLevel`), so it has no one value; the caption says so.
- The slider and toggle reset when the table remounts (Grid and back, another trainer).

- "Common" = not legendary, not mythical, not baby (each species has exactly one rarity).
- Underlines that mark a selected state (Type Coverage's filter, tabs) and field underlines are not links and stay.
- `verify:team-builder` fails 2 checks on this machine because Chrome now serialises `justify-content: flex-start` as `flow-start`; the card positions are unchanged. Not touched by this branch.
# Results: Frontier Sets & Trainers, every set shown + Grid/List, 2026-12-18

Branch `feature/frontier-sets-list`, from `main`. Owner's request; no mockup (owner: "base it on the existing pages").

| Area | Change |
|---|---|
| Sets | Every set at once: "Show more" and the 24-card page are gone. |
| Trainer pool | Every set at once: "First 12" and "Show all N" are gone. |
| Grid / List | The Pokédex's Grid/List switch (`ToggleSwitch`) in the Sets controls and above each trainer pool; one choice shared by both. Grid is the cards as before. |
| List view | `SetsTable.tsx`: Bulbapedia's set table, text only (no sprites): Set · Pokémon · Item · four Moves · Nature · Base stats (6) · EVs (6) · Stats at Lv. 50 (6). Every header but Moves sorts. |
| Suite | `verify:frontier-reference` sections 5–6: no paging, the list view, set #0's final stats by hand, header sort, the pool table at the trainer's IVs. |

## Assumptions

- **No ability column**: a Gen 3 Frontier mon's ability is the personality's low bit (pokeemerald `CreateBoxMon`), and the personality is rolled for the nature, so it is random.
- **Final stats at Level 50**: Open Level scales to the player's highest level (60+), so there is no one level to print. IVs: 31 in the Sets view (the best a set rolls; the IV depends on the trainer that draws it), the trainer's own IV in a trainer pool. The table's caption says so.
- Open Level-only sets are marked "Open" after the set number in the list.
- Moves are plain text (Bulbapedia's type-coloured cells would be fills, which the design system forbids).
# Results: Pokédex BST range + Rarity drop-down; no link underlines, 2026-12-18

Branch `feature/pokedex-rarity-bst-links`, from `main`. Owner's request.

| Area | Change |
|---|---|
| Pokédex filters | "Base stat total" range, first in Base stats (placeholders 175–720). Rarity is a drop-down of checkboxes, Common · Legendary · Mythical · Baby, OR-ed: Common alone excludes the other three. |
| Filter model | `MultiFilter.presentation: 'dropdown'` draws a multi as a select-shaped trigger over checkboxes (`CheckDropdown` in FilterPanel). Same value and matching as the middot row. |
| Links | Every link underline removed: species-page egg groups and learnset moves, species-card egg groups on hover, Frontier `.bf-link` hover, Damage calc `.dcalc-link`, Team Matchup `.tm-link`, Type Coverage "clear", credit-line anchors. Hover colour changes stay. |
| Suites | dex-filters (BST, Rarity), species-page (move link has no underline), frontier-reference (link has no underline at rest or hover). |

## Assumptions

- "Common" = not legendary, not mythical, not baby (each species has exactly one rarity).
- Underlines that mark a selected state (Type Coverage's filter, tabs) and field underlines are not links and stay.
- `verify:team-builder` fails 2 checks on this machine because Chrome now serialises `justify-content: flex-start` as `flow-start`; the card positions are unchanged. Not touched by this branch.

# Results: Battle Frontier redesign (all pages but the Challenge Tracker), 2026-12-15

Branch `feature/frontier-redesign`, from `origin/main` at `a76ff7d`. Mockups `public/mockups/frontier-redesign-*.html`,
approved as drawn. Nothing pushed or merged. The tracker's game filter is its own branch
(`feature/frontier-tracker-game-filter`).

## What changed

| Area | Change |
|---|---|
| Facilities | Index of facilities (image, one sentence, Formats/Brain), an article per facility (lead, BP one line per format, infobox with image + 4 facts, the Brain with its teams), the shared rules one click down. Emerald and Platinum/HGSS. FireRed/LeafGreen: a notice pointing to Trainer Hill & Tower. |
| Brains | A rail of Brains, one at a time; facts as key-value rows; Silver and Gold teams as cards. Noland's rental ranges behind a disclosure. |
| Sets & Trainers | Sets as cards, 24 at a time ("Show more"); a trainer list beside the selected trainer's pool (first 12, "Show all"). Streak lookup unchanged. |
| Trainer Hill & Tower | Article layout (rule, prize list, infobox with image); the record and attempt log kept; floors as disclosures (1–2 open). |
| Team cards | `team-builder/ui/FrontierMemberCardV2` (+ `frontierBuild.ts`) draws the signed-off `MemberCard variant="compact"` unchanged, in the Team Library's `.tb .tb-team-members` host: 127px. |
| Images | 15 Bulbapedia files in the `frontier-art` release of `pokeapp-sprites`, runtime-cached by the existing artwork rule. |
| Suite | `verify:frontier-reference` sections 2b–6 rewritten for the new layout (254/254). |

## Table audit

- Dropped: the per-facility 12-row fact block (now 4 infobox facts), the per-facility "Brain team" row, the team tables (Pokémon/Item/Nature/EVs/Moves) on Brains, Facilities, Sets, Trainers and Hill/Tower (now cards plus the detail strip), the 6-column trainers table (now a list).
- Kept, one click down: Symbols / Prints, Level rules, Banned species, BP shop (shared view); Noland's rental ranges (disclosure); the Hill/Tower record and attempts (they are the user's own data).

## Assumptions

- Brain teams in the bundle have no ability slot (pokeemerald's Brain mons store none), so their cards show the nature only; Frontier sets likewise. Nothing invented.
- The cards draw official artwork (MemberCard's own choice), not the game sprites the tables used. Still static, so the owner's "no animated sprite" rule holds.
- BP: a table that climbs by one to a cap reads "1 for set 1, +1 each set, 15 from set 15 on"; every other table keeps its exact runs.
- Sets page size 24, trainer pool first look 12 (the mockup drew 18 and 12).
- The index's images share one credit line; each article's image carries its own.
- Trainer Hill & Tower keeps the record table and attempt log, which the mockup did not draw.

## Checks

- `verify:frontier-reference` 254/254: index/article/shared for Emerald and Gen 4, every BP spot check against the disassembly kept, all 15 image URLs answer 200, cards 127px and `MemberCard`/`teamBuilder.css` untouched, accent ≤ 2, no shadow, 390 px fits.

# Results: Battle Pike tracker (Emerald), 2026-12-05

Branch `feature/frontier-pike-tracker`, based on `preview-all` at `e4f3964`. That is the only branch holding both
tracker document v2 (S3, `feature/frontier-tracker-games`) and the Pike odds tool #24 (S7, `feature/frontier-pike-odds`);
neither is merged to main. Nothing pushed or merged.

## Owner review, 2026-12-06: door first, nothing else

The hallway panel keeps only **the door taken**, then **the room found** (with its chance, from the odds tool) and **what happened in it**: the Pokémon battled, the wild ones met, the status, the heal. Removed: the party step, the hint step, the hallway note (open and edit), the log's Hint column and the home's hinted-door table. Consequences, logged:
- The party is no longer recorded (`PikeHallway.party` is optional). A stored one is still checked. The room chances and the expected frequencies use the party the game most likely left (`partyAt`).
- Refusals that needed the party (healing off, a Double with one able, the status room with no one free) apply only to a stored party. Party-free ones stay: a heal room in a challenge's first hallway (healing always starts off, `BattlePikeCorridor` line 14), the status room's targets per door, the wild room's species, Lucy, detail in the wrong room. Done-when 3's "odds tool's wording" now holds in the model, for a stored party; the panel can no longer produce that refusal.
- Hints stay in the model (old data, the hand-computed checks) but are never asked.
- **"Not seen" is a checkbox** to the right of a Single or Hard trainer's 2nd and 3rd pickers (the first always comes out; a Double's two always do). The trainer pickers offer no "Unknown". Ticking the 2nd ticks the 3rd; unticking the 3rd unticks the 2nd. Stored as `species: null`; a slot not filled yet has no `species`. Lucy's three pickers are unchanged (Unknown stays in their list).

## What changed

| Area | Change |
|---|---|
| Step 0 | `docs/status/frontier-pike-tracker/sources.md`: each room type -> the facts it exposes, with file:line at the pokeemerald pin `c925b84`. |
| Model (`tracker/model.ts`) | `Battle.pike` (the hallway) and `Run.openHallway` (the one being logged). `pikeProblem` / `pikeHallway` validate; `stateProblem` comes from `tools/pike/pikeMath.ts`. A hallway is logged at the game's room number (`nextPikeN`); a cleared hallway counts two rooms. The outcome text reads "N rooms cleared" for the Pike. |
| Document | v2 -> v3 (`v2ToV3`: a pure stamp, every v2 field kept). Registered in `trackerStore.ts`. Committed v2 fixture: `docs/fixtures/bf-tracker-v2.json`. |
| Rules (`tracker/pike.ts`, `tracker/pikeData.ts`) | Open, close, edit and refuse a hallway. The party default follows the game. Totals; insights (the expected values come from `hintOdds` / `otherDoorOddsByHint` / `unhintedDoorOdds`); the odds-tool prefill. Wild room species by streak header. |
| UI (`tracker/PikePanel.tsx`, `TrackerPage.tsx`, `tracker.css`) | Pike run: open hallway (party · hint · door · room with its chance · detail), Next hallway / Lost here, note, retire. Hallway log with Edit (checked on Save) and Undo. Run totals. Pike insights on home. The stats panel counts rooms for the Pike. |
| Odds tool (#24) | Prefill only: `tools/pike/pikeHandoff.ts` (the Damage Calculator's one-shot handoff pattern), read by `PikeTool.tsx` state initializers. |
| Suites | `verify:frontier-tracker` A12 (model) and B14 (browser), plus Pike screens in B10 (themes) and B11 (narrow). `verify:store` §7 (v2 fixture, export -> import, sync row). Version-2 assertions moved to 3 in `verify:store`, `verify:frontier-tracker` and `verify:frontier-reference`. |

## Done when

1. **Full run, edited, survives reload, export/import, sync shape.** B14 logs 14 hallways in the app, including every room-type path and Lucy at room 28. It edits room 4, reloads mid-hallway, and round-trips the account menu's Export -> Import with identical stored bytes. `verify:store` §7 covers export -> import with a hallway and an open hallway, the sync row `{ name, version: 3, data }` read back through `migrate`, and the first sync's merge.
2. **v2 opens as v3, old runs intact.** `bf-tracker-v2.json` holds Dome, Factory, Pyramid with an open floor, a Pike run logged as battles, Hill, Tower, Platinum and an unknown field. Read from storage and imported, it equals the file at schemaVersion 3. Reading writes nothing; a v4 file is refused.
3. **Impossible entries refused in the odds tool's wording.** A party state is refused with `pikeMath.stateProblem`'s own text (asserted against the function and as a literal, in Node and in the browser). 15 more refusals, each a literal, each leaving the document unchanged.
4. **Observed vs expected, ≥ 3 hand-computed assertions.** A12 has 7 (arithmetic below). B14 checks that the home table renders the model's numbers.
5. **Gate.** `npm run check -- --since preview-all`: see Checks.

### Hand-computed insight values (A12)

Five hallways; party "3/0/off" = 3 able, none statused, healing rooms off.
- H1 People→1, door 1, 3/0/off: hinted People with healing off -> Single only (1).
- H2 Pokémon→2, door 1, 3/0/off: another door -> Single, A person, Status, Double, 1/4 each.
- H3 no hint, door 3, 2 able / 1 statused / healing on: every room 1/8 (hinted 1/8 each; unhinted 6 of 8 hints allow it, ×1/6 = 1/8).
- H4 Nostalgia→2, door 2, 3/1/on: Status 1/2, Heal one or two 1/2.
- H5 Pokémon→3, door 3, 3/0/off: a Hard battle is never hinted with healing off -> Wild 1.
- Expected: Single 1 + 1/4 + 1/8 = 1.375; Status 1/4 + 1/8 + 1/2 = 0.875; Wild 1/8 + 1 = 1.125; Heal one or two 0.625; Double 0.375; Hard 0.125; Full heal 0.125. Sum 5.
- Hinted door taken 3 times: heal expected 0 + 1/2 + 0 = 0.5, wild expected 1.
- No hint, fresh party: the door is the hinted one 1/3 of the time. Single = (1/2)/3 + 2/3 × 7/60 = 11/45; Status = 8/45; Hard = 7/60.

## Assumptions and decisions (logged, not asked)

1. **A hallway is one Battle at the game's room number `n` (2, 4, …, 28).** The game counts two rooms per door choice (`battle_pike.inc`). The tracker's Pike unit was already "room" (14 per challenge, Lucy at 28, BP per 14), so the loader, `brainAt`, labels and BP read it unchanged. A cleared hallway counts 2 in `wins`. A v2 Pike battle (no `pike`) still counts 1, so old runs keep their meaning.
2. **Party state is stored as `statusCount` (0 to able), not the brief's `anyStatus` boolean.** The odds need "at least one able with no status" (`anyHealthy`), which `anyStatus` alone cannot give. `anyStatus` is `statusCount > 0`.
3. **Lucy's room is stored as `room: 'brain'`** (`PIKE_ROOM_BRAIN`), a 9th value beside the 8 room ids. Whether she is due is derived from the loader at the symbols held, never typed. Her three are `Battle.opponents` and the symbol comes from the loader, as for Brandon.
4. **Detail by room** (sources.md):
   - Single and Hard: one trainer with three Pokémon.
   - Double: two trainers with one Pokémon each (`FillFrontierTrainersParties(1)`).
   - Wild: a list of encounters, possibly empty, since an encounter is random.
   - Full heal: nothing, always the whole party.
   - NPC: nothing. The person has no effect, and which of 25 sprites it was cannot be filled reliably, so it was dropped.
   - The hallway's W/L is the room's result.
5. **The party defaults as the game leaves it** (`partyAt`): fresh at each challenge's first door; after a full heal or a won Hard battle the party is healed with healing rooms off; after a person, nothing changes; a status room adds its hits; after anything else healing rooms come on. The owner corrects it with a tap.
6. **Expected room frequency** sums the odds tool's chance per logged hallway, by case: hinted door taken (conditioned on the hint's category), another door, or no hint (1/3 hinted + 2/3 unhinted). Lucy's hallways are left out because every door is hers.
7. **Editing a logged hallway uses a draft and Save** (checked like closing), not "every tap saves" as for the open hallway. An edit can pass through impossible states on the way. LogAdd's local state plus a commit button is the existing pattern.
8. **No mockup.** The brief asked to copy the Pyramid panel with no new pattern, so the panel reuses its regions and classes. The owner's mark-up is still welcome.
9. **The odds tool's only change is the prefill.** The link sets the tool's own inputs: healing, the three slots' conditions, the streak at the hallway (`n - 2`) and the symbols held.

## Checks

- `npm run check -- --since preview-all`, first run: typecheck, lint (12 files), build, frontier-data, **frontier-tracker 402/402**, infra, store, **tools 350/350** PASS. Two failures outside this change:
  - `verify:app`: "returning to heartgold-soulsilver triggers 0 data fetches". Three Gen 5–6 learnset files (black-2-white-2, x-y, omega-ruby-alpha-sapphire) were fetched on a page switch.
  - `verify:frontier-reference`: 238/239, the 882-row scroll p95 was 57 ms against a 50 ms limit.
  - On the base (`e4f3964`, a sibling worktree): `verify:app` fails the same check (it fetched x-y, omega-ruby-alpha-sapphire and sun-moon learnsets): **pre-existing, not this change**, left alone. `verify:frontier-reference` passed there 239/239.
  - Re-run on this branch: `verify:frontier-reference` **239/239** (scroll p95 36 ms). The 57 ms was machine timing. One attempt in between timed out loading the dev server (cold start), before any check ran.
  - `verify:frontier-tracker` re-run after the screenshot additions: **402/402**.
- So everything this change touches passes. The gate as a whole stays red only on `verify:app`'s pre-existing learnset fetch, which fails on the base too.
- Screenshots: `docs/status/frontier-pike-tracker/`, light and dark at 1440 px (open hallway, log, home, insights) and 390 px. Also the refusal, Lucy, an edit, and the odds tool prefilled.

## Tracker "Show artwork" (2026-12-17)

- The box lives in every Emerald run head (the Gen 4 tracker has no species pickers).
- Off by default; stored per device under `pokeapp:tracker-artwork`, outside the tracker document, so not exported or synced.
- Blank silhouette = Tabler `IconPokeball` in `--color-border-strong`.
- Picks still clear on reload as before (the log row is local until logged); only the box persists.

## Less text (2026-12-19, `feature/less-text`)

Owner: "too much text… at least half can go… explanations inside an info icon, not in plain sight". Poképedia excluded for now; the Glossary keeps its text.

- New `InfoTip` (ds, `design-system/components/info-tip.md`): Tabler info icon; hover, keyboard focus or a tap opens it; Escape, a tap elsewhere or a scroll closes it. The panel is portalled to `<body>` (no scroller clips it, paragraphs can sit behind a heading) and stays in the DOM, hidden.
- Moved behind it: Team Matchup's notes on every tab (Matrix cell legend, Speed modifiers per gen, damage method, Monte Carlo method, Scan columns, Gauntlet healing rules, Switching "Safe"…); calculator and tool method notes; the Tools index blurbs; Frontier facility rules, Noland's team, the Castle/Pike mechanics, the HGSS caveat (a short line stays in sight).
- Shortened in place: long labels and their parentheses (Item Clause, Nuzlocke mode, Residual damage, Battle number…), empty states, result lines.
- Kept in plain sight on purpose: values, names, controls, errors and validation messages, warnings that change the answer, the image credit.
- Not touched: the frozen Team Building screens (Team Display, Library card, coverage panel, Build Form), the Poképedia.
- Measured on 86 screens (empty state, Gen 4): explanatory sentences in plain sight 47 sentences / 946 words → 13 / 231 (−76%); the 13 left are data or short states. With a real team vs Champion Cynthia: Matrix 483 → 372 visible words, Speed 218 → 149, Outcome 140 → 69, Scan 119 → 70, Gauntlet 133 → 103. All visible words across the 86 screens: 11,543 → 10,353; the rest are labels, names and values, which stay.
- Assumption: the Damage Calculator's result sentence (Showdown style) and its rolls are values, so they stay; only the "Move N" captions, the DV notes and the reasons were cut.
- The Journal is gone from the Scenario links ⓘ wording (dropped feature); the stored link field is unchanged.
- Parallel work seen in this working tree, not mine, left uncommitted: the Nuzlocke Tracker (`src/modules/nuzlocke/`, curated nuzlocke data, CLAUDE.md lines naming it the fifth selector exception and a phone-first exception).

## Nuzlocke tracker, slice 1 (`feature/nuzlocke-encounters`)
- Built: Run home, Areas board + per-area page (all methods on one page, grouped by method), Species coverage, Unlocks; Emerald only (`NUZLOCKE_GAMES`). Run = append-only event log; document `nuzlocke` (key `pokeapp:nuzlocke:v1`, `sync:false`).
- Assumption: board "waiting" = no wild method open but a locked one still unused. An area whose first encounter is already caught is "done" even with locked methods left, unless the per-method clause is on.
- Assumption: added "Undo last entry" and "Mark dead" (not in DESIGN.md), needed to correct mistakes and to feed the graveyard before slice 2.
- Open: Repel rule per game is unverified (`repel.ts`); `feebas-tile-fishing` has no unlock; curated areas artisan-cave, mirage-island, roaming-hoenn are `verified:false`.
- Fixed in browser pass at 390 px: the shell nav covered the last row (`.nz-page` bottom padding) and the log sheet (now a portal to `<body>`).
- Checked: tsc, eslint, `verify:curated`, `verify:nuzlocke` 36/36 (run from a Linux copy); browser: save a catch, reload persistence, Old Rod unlock (open areas 38 → 62), species tabs, `?layout=1`, dark theme, no shadows, no horizontal scroll. Not run here: `npm run check -- --since <base>` (Windows tooling), offline.

## Nuzlocke tracker, slice 2 run core (`feature/nuzlocke-run-core`)
- Built: Party / Box / Graveyard tabs (first six catches are the party, six at most, explicit moves are `party` events); a death sheet (area pre-filled with the catch area, optional cause); Revive only when "No revives" is off; a Rules screen on the Run home. Area detail now splits floors/rooms with per-floor chances and has prev/next arrows (earlier commit).
- Assumption: rules are read live by every projection, so a rule change applies to the whole log with no migration; no separate "retroactive" step.
- Assumption: all six presets keep identical toggles until the variant screens (slice 4) give them something to differ on.
- Not done: linking a catch to a Collection entry (needs a UX decision on how to pick the entry; the Collection schema stays untouched).
- Checked: tsc, eslint, `verify:nuzlocke` 50/50; browser at 390 px: catch, to box, mark dead with cause, graveyard text, rules toggle, revive, counts.

## Nuzlocke tracker, slice 3 Repel planner (`feature/nuzlocke-repel`)
- Built: Repel tab (By lead level / By species) over walk, surf and Rock Smash rows; reproduces the mockup (Route 119 surf, lead 31 = Tentacool only; Pelipper cannot be isolated, overlap named).
- Repel rule VERIFIED for Emerald against pret/pokeemerald `wild_encounter.c`: lead = first non-fainted, non-egg mon; walking, surfing and Rock Smash check it; fishing does NOT, so rods are not offered. Other games stay unverified.
- Not done: time-of-day / swarm rows (Emerald has none; they arrive with a Gen 2/4 game); "manual override" (undefined beyond the existing Failed / Fled / Skip and unlock ticks: owner to say what is missing); route map overlay is the Areas map.
- Checked: tsc, eslint, `verify:nuzlocke` 52/52; browser at 390 px.

## Nuzlocke tracker, slice 4 heavy (`feature/nuzlocke-heavy`)
- Built: Next-battle row on the Run home (Emerald gym leaders, Elite Four, Wallace, in play order from the trainer bundle; rematches excluded), Boss beaten / Undo (stored as `badge` events), a Prep screen (level cap = the boss's top level, their team, how many of yours are alive), Soul Link as a rule and preset, with a partner-catch field on the log sheet, a Partner died button and a link note on the death sheet.
- Assumption (Soul Link): one run document with a text `partner` on each catch event, not two linked documents; the partner's side is logged by hand.
- Assumption: level cap = the boss's highest party level (Roxanne 15 ... Wallace 58), shown as a note; the rule only informs, nothing is enforced.
- Not done: over-cap warning on party levels (the run does not store party levels after the catch); Collection link.
- Checked: tsc, eslint, `verify:nuzlocke` 60/60; browser at 390 px: boss/undo/prep, Soul Link catch, partner died note, no horizontal scroll.
- Team Building (owner, 2026-12-19: "yes" to the locked screens). Measured with seeded teams: My Teams, the Team Display, the Build Library and the Build Form show no explanatory sentence in plain sight (move lists only, and the Build Form already keeps its notes in label tooltips, `LabelTip`, by the owner's 2026-10-04 design). Cut: the team coverage panel's empty state ("No weaknesses, no immunities."), the transfer modal's two notes (the lossy-export reason behind an ⓘ). Layout, sizes and the confirmation dialogs unchanged.
- `verify-team-builder`: Chrome 159 reports `justify-content: flex-start` as `flow-start`; the two Team Display alignment checks accept both (owner, 2026-12-19).

## Nuzlocke tracker fixes (`feature/nuzlocke-tracker-fixes`)
- Every logged encounter spends its area: gifts, fossils, statics, trades and eggs too (owner, 2026-12-23: a Rustboro fossil left the city open). A gift-only area with a log moves from "no wild" to done; once spent, every method's rows close, gift rows included.
- Assumption: the starter stays exempt, identified as the run's first encounter when it is a gift. The rule keeps its stored key `exemptGiftsTradesStarter`; its label is now "The starter is exempt".
- Run home: "Next battle" row and Boss beaten / Undo kept as before; below them an "All bosses" row (collapsed by default, owner 2026-12-23) expands the full list (Gym 1-8, Elite Four, Champion) with Beaten / Next as text; any row opens its prep.
