# Run script: importing a recorded run

Challenge Tracker → **Import run** reads a `.txt` script or a `.json` file.
Code: `src/modules/battle-frontier/tracker/importRun.ts`. Suite: `verify:frontier-tracker` A13.

- **All or nothing.** Any problem in the file is listed (with its line) and nothing is written.
- **Never in the file:** Brains, symbols, BP. The app derives them; the BP ledger gets the line each completed set earns.
- **Duplicates are skipped**, not doubled: by `number:` when the file gives one (the run's number among its facility's runs, as the tracker shows it), else when the tracker already has a run of that facility, format and level starting with the same battles (or more of them).
- **A log that grows extends its run.** If an ONGOING run in the tracker holds the first battles of the file's run, the new battles are added to it (a loss ends it) and any newly earned BP line is added once.
- Species by name (`Mr. Mime`, case and punctuation ignored) or id (`122`, `#122`). `-` = unknown.

## Text format

`#` starts a comment. A file holds any number of blocks.

```
run: tower singles lv50 2026-12-10     # facility format level [date]
number: 1                              # optional
outcome: lost                          # optional: ongoing|lost|retired|cleared (default: lost if the last battle is L)
ended: 2026-12-10                      # optional
note: first Tower run
1 W Pikachu, Raichu, Vulpix            # battle  RESULT  3 opponents
2 W Pikachu Raichu Vulpix              # commas optional when every name is one word
8 L Pikachu, -, Vulpix | note: crit    # "|" adds: note: … | pair A + B | dropped 1-3
```

- facility: `tower dome palace arena factory pike pyramid`; format: `singles doubles multi link-multi`; level: `lv50 open`.
- Battle numbers are as the tracker logs them (Dome: 4 per tournament; Pike: room number, 2 per hallway). A loss must be the last battle.
- **Dome:** `dome: A, B, C` (the team), and per battle `| pair A + B | dropped 2` (the opponent's slot that sat out).
- **Factory:** `draft 1: A, B#2, C` (`#n` = Frontier set index) and `swap 5: Out > In`.
- **Pyramid floors and Pike hallways** carry detail (trainers, wild, items, doors, rooms): use JSON. In text they are a result line with `- - -`.

```
speed: hill Normal                      # hill = Emerald's Trainer Hill, tower = FR/LG's Trainer Tower; then the mode
15 12:03.45                             # floors time [date]
20 20:00.00 2026-12-11

gen4: platinum tower streak 12 best 30 silver gold   # platinum|hgss; tower factory hall castle arcade
```

Gen 4 only sets the facility's streak, raises best, and adds prints (it never lowers anything).

## JSON format

```json
{
  "runs": [{
    "facility": "tower", "format": "singles", "levelMode": "lv50", "startedAt": "2026-12-10",
    "number": 1, "outcome": "lost", "endedAt": "2026-12-10", "note": "…",
    "dome": ["Metagross", "Salamence", "Gengar"],
    "drafts": [{ "atBattle": 1, "rentals": ["Pikachu", { "species": "Raichu", "setIndex": 2 }, "Vulpix"] }],
    "swaps":  [{ "atBattle": 5, "out": "Pikachu", "in": "Gengar" }],
    "battles": [
      { "n": 1, "result": "W", "opponents": ["Pikachu", 26, null] },
      { "n": 4, "result": "W", "opponents": [1, 2, 3], "dome": { "pair": ["Metagross", "Gengar"], "dropped": 2 }, "note": "…" },
      { "n": 2, "result": "W", "opponents": [null, null, null], "pike": { "door": 1, "room": "single" } },
      { "n": 3, "result": "W", "opponents": [null, null, null], "pyramid": { "trainers": [], "wild": [], "items": [] } }
    ]
  }],
  "speed": [{ "facility": "trainer-hill", "mode": "Normal", "attempts": [{ "at": "2026-12-10", "floors": 15, "time": "12:03.45" }] }],
  "gen4":  [{ "game": "platinum", "facility": "tower", "streak": 12, "best": 30, "silver": true, "gold": false }]
}
```

`pike` and `pyramid` use the tracker's own shapes (`PikeHallway`, `PyramidFloor` in `tracker/model.ts`). One the game's rules refuse (a Pike room the odds tool rejects, a Pyramid trainer with two species) is an error, not a silent drop.

## The emulator's run log (`pokeapp-bf-runlog`)

```json
{ "schema": "pokeapp-bf-runlog", "version": 1, "game": "emerald",
  "battles": [ { "facility": "palace", "format": "singles", "levelMode": "lv50", "n": 1, "result": "W",
                 "opponents": [246, 303, 104], "...": "other fields are ignored" } ] }
```

- Only `game: "emerald"`, `version: 1`. Per battle: `facility`, `format`, `levelMode`, `n` (as the tracker logs it), `result` and 3 species ids in `opponents`.
- A run is the battles of one facility/format/level from `n` = 1 up; the next `n` = 1 starts a new run.
- `result: "?"` is a battle still under way: it is not logged and the run stays ongoing. Import again later with the finished log and the run is extended.
- The log has no date: runs start on the day of the import. `mons`, `streakBefore`, `emuFrame` and the rest are ignored.

## Into one run (replace)

- **From a run's page:** "Import into this run" **replaces** that run's battles with the file's. The run keeps its start day; the file must hold exactly one run of the same facility, format and level. A closed run (lost, cleared, retired) is refused, and the button is not shown on it.
- **From the home page, by file name:** a file whose name carries a run number (`run3`, `run 3`, `run-3`, `run_3`, `run#3`: `palace-run3.json`) replaces that run of the file's facility (the number the tracker shows). The file holds one run. No such run, or a closed one, is refused. `E_BF_runlog.json` has no number, so it is added as described above.
- **A name that disagrees with the page** (`run2` on run 1's page) is refused. Nothing is written on any refusal.
- A file ending in a loss closes the run. The BP ledger keeps its lines and gains those of newly finished sets.
