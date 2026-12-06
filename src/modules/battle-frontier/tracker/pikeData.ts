/**
 * The Battle Pike's wild room, as data (the Pyramid's pyramidData.ts is its pattern).
 * From pret/pokeemerald @ c925b8482d05 (docs/status/frontier-pike-tracker/sources.md):
 *
 *   - src/data/wild_encounters.json `gBattlePikeWildMonHeaders`: four headers, each
 *     Seviper, Milotic and one more; the same for Lv50 and Open Level;
 *   - src/battle_pike.c:1154-1170 GetBattlePikeWildMonHeaderId: the header by the
 *     level mode's win streak, <= 20 / 40 / 60 challenges of NUM_PIKE_ROOMS (14).
 *
 * Species ids are national dex numbers (the loader's Gen 3 ids).
 */

/** Seviper 336, Milotic 350, then Dusclops 356 / Electrode 101 / Breloom 286 / Wobbuffet 202. */
export const PIKE_WILD_HEADERS: readonly (readonly number[])[] = [
  [336, 350, 356],
  [336, 350, 101],
  [336, 350, 286],
  [336, 350, 202],
]

/** The header in force while in the room: the win streak then (room `n` entered: n - 1). */
export function pikeWildHeader(streak: number): number {
  return streak <= 20 * 14 ? 0 : streak <= 40 * 14 ? 1 : streak <= 60 * 14 ? 2 : 3
}

/** The species the wild room at room number `n` can hold. */
export const pikeWildPool = (n: number): readonly number[] => PIKE_WILD_HEADERS[pikeWildHeader(n - 1)]
