# Battle Pike tracker: what each room exposes (Step 0)

Source: pret/pokeemerald @ `c925b8482d05fb882d6b64e523653cae599e025f` (the pin in
`scripts/trainers/sources.mjs`), read from `.cache/trainers/pokeemerald` (its git
objects, so the two script files outside the sparse checkout are read at the same pin).
Short names: `bp.c` = `src/battle_pike.c`, `bp.inc` = `data/scripts/battle_pike.inc`,
`room.inc` = `data/maps/BattleFrontier_BattlePikeRoomNormal/scripts.inc`,
`hall.inc` = `data/maps/BattleFrontier_BattlePikeThreePathRoom/scripts.inc`.

A field is logged only when the game shows the player the fact. Anything not sourced is dropped.

## The hallway (every room type)

| Fact | Loggable? | Source |
|---|---|---|
| Hint category: People / Whispering / Nostalgia / Pokémon | Yes, when the player asks | `bp.c:512-522` (`sRoomTypeHints`), `hall.inc:169-212` (`pike_gethint`, the four texts) |
| No hint | Yes: the player can decline ("No" / B) | `hall.inc:174-185` |
| Hinted door: left / center / right = 1 / 2 / 3 | Yes, said with the hint | `hall.inc:187-203` (`pike_gethintroomid`), `bp.c:1347` (`Random() % 3`), `include/constants/battle_pike.h:16-18` |
| Door taken: 1 / 2 / 3 | Yes | `bp.inc:72-85` (`PIKE_ROOM_LEFT/CENTER/RIGHT` into `VAR_0x8007`) |
| Room found: one of the 8 room types, or Lucy's room | Yes, by what happens in it | `bp.inc:87-106` (`pike_setnextroom`, `pike_getroomtype`), `bp.c:1014-1092` (`GetNextRoomType`) |
| Party at the hallway: able to battle (1-3), how many of them have a status | Yes, on the party screen | `bp.c:982-1012` (`AtLeastOneHealthyMon`), `bp.c:1482-1499` (`AtLeastTwoAliveMons`) |
| Healing rooms disabled | Yes, inferred: disabled in each challenge's first hallway (the party is healed in the lobby), then after any room the party left fully healed (HP, PP and status) | `BattleFrontier_BattlePikeCorridor/scripts.inc:14` (`pike_nohealing TRUE`), `BattleFrontier_BattlePikeLobby/scripts.inc:153` (`HealPlayerParty`); `bp.inc:148-170`, `184-199` (`pike_ispartyfullhealth` -> `pike_nohealing`), `bp.c:1551-1588` (`IsPartyFullHealed`) |
| Lucy's hallway: the hint lady warns of a "terrifying event"; every door is Lucy's room | Yes, derived from the streak and symbols (never typed) | `hall.inc:156-167`, `bp.c:1336-1341` (`SetHintedRoom`: `PIKE_ROOM_BRAIN`), `bp.c:1024-1025` |

Each door choice adds 2 to the win streak and to the challenge counter (entering, then
leaving the room): `bp.inc:88-93`, `152-157`. 7 hallways per challenge, 14 rooms (`NUM_PIKE_ROOMS`).

## Room by room

| Room (`PIKE_ROOM_*`) | Loggable facts | Not loggable (dropped) | Source |
|---|---|---|---|
| Single battle (0) | ONE trainer with THREE Pokémon; trainer id (from its intro and sprite), each Pokémon's set; won / lost | — | `room.inc:24-46`; `battle_tower.c:2101-2107` (`FillFrontierTrainerParty(FRONTIER_PARTY_SIZE)`); `bp.c:1387-1417` (`PrepareOneTrainer(FALSE)`: battleNum 1 row) |
| Hard battle (6) | Same as Single; after a win the party is fully healed (`HealPlayerParty`) | — | `room.inc:48-81` (heal: 68-81, line 76); `bp.c:1387-1417` (`PrepareOneTrainer(TRUE)`: battleNum 6 row) |
| Double battle (7) | TWO trainers with ONE Pokémon each; trainer ids, sets; won / lost | — | `room.inc:218-252`; `battle_tower.c:2115-2121`, `1620-1625` (`FillFrontierTrainersParties(1)`: A and B, one each); `bp.c:1419-1458` |
| Wild Pokémon (5) | The species met (0 or more encounters: random in grass, rate 10); lost if the party falls | Per-encounter run/flee | `bp.c:1105-1170` (levels and moves, header by win streak: <=280 / <=560 / <=840 / more); `src/data/wild_encounters.json` `gBattlePikeWildMonHeaders` (Seviper, Milotic + Dusclops / Electrode / Breloom / Wobbuffet); `wild_encounter.c:563-575`; `bp.inc:184-199`; lost: `BattleFrontier_BattlePikeRoomWildMons/scripts.inc:17-21`, `32-41` |
| Status (3) | The status (Toxic, Freeze, Paralysis, Sleep, Burn: the attack's message names it); how many Pokémon it hit (0-3) | Which Pokémon was shuffled first | `room.inc:254-351`; `bp.c:871-980` (`TryInflictRandomStatus`: targets the first 1 / 2 / 3 healthy Pokémon by counter <=4 / <=9 / more, 893-897; type rerolls, ability only blocks, 968-977) |
| Full heal (1) | Nothing to choose: the whole party is healed | Number healed (always the party) | `room.inc:203-216` (`special HealPlayerParty`, 211) |
| Partial heal (4) | Number healed: 1 or 2 (the gentleman says which) | Which Pokémon | `room.inc:523-547` (`pike_healonetwomons`, "restore one / two"); `bp.c:754-759` (`(Random() % 2) + 1`), `1259-1319` |
| NPC (2) | Nothing: the person only talks (NO effect) | Which person: sourced (25 sprites), but they differ only by overworld sprite and the constants (`MAN_1`, `MAN_3`, `MAN_5`, `WOMAN_2`, `GIRL_3`...) cannot be told apart by name, so the field cannot be filled reliably: dropped. An effect: there is none | `room.inc:499-513` (`pike_getnpcmsg`, then `release`); `bp.c:576` (graphics), `1094-1098` (`Random() % ARRAY_COUNT(sNPCTable)`), `267-419` (`sNPCTable`, 25 rows), `761-773` (speech by counter) |
| Lucy (8, `PIKE_ROOM_BRAIN`) | Pokémon healed before her (0, 1 or 2, said aloud); her three; won / lost; the symbol is DERIVED (loader) | — | `room.inc:83-201` (`pike_prequeenheal` 87-91, 184-201; battle 119-157); `bp.c:524-532`, `1538-1544` (`sNumMonsToHealBeforePikeQueen` by hinted index and door); `bp.c:1501-1531` |

## Rules the log can enforce (all from the code above)

- A door is 1-3; the hinted door is 1-3 or absent with no hint.
- The hinted door holds a room of the hint's category; an unhinted door never does
  (`bp.c:1027-1045`). With healing rooms disabled no door holds a heal room
  (`bp.c:1066-1079`, `1348-1366`); a Double needs two able to battle, a Status room one
  able Pokémon with no status (`bp.c:1056-1065`, `1369-1372`).
- A party state is checked with the odds tool's own `stateProblem` (`tools/pike/pikeMath.ts`).
- A status room hits at most `statusTargets(door)` Pokémon and never more than are able with no status.
- Wild species: only the three of the header for the streak.
- Detail belongs to its room: trainers only on battle rooms (one on Single / Hard, two
  on Double), species list only on Wild, status only on Status, a heal count only on
  Partial heal (1-2) and Lucy (0-2).
