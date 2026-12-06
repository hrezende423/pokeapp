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
