import type { FacilityId, FrontierFormat } from '../data'

/**
 * Which of a trainer's three the owner can have seen, for the tracker's "Not seen"
 * checkboxes (LogAdd's OpponentPicks). PURE.
 */

/** undefined = not chosen yet; null = Unknown or Not seen. */
export type Pick = number | null | undefined

/**
 * How many of a trainer's three always come out: the first in a Single battle, the
 * first two in a Double or Multi. Any later one goes unseen when you lose before
 * it. null for the Dome, whose bracket shows every opponent's three in advance.
 */
export function alwaysSeen(facility: FacilityId, format: FrontierFormat): number | null {
  if (facility === 'dome') return null
  return format === 'singles' ? 1 : 2
}

/**
 * A stored three (null = unknown or not seen) as the pickers' picks. The store
 * keeps one null for both, so an OPEN record (a hallway or floor still being
 * filled in) reads every null as not filled yet. A LOGGED one reads a null after a
 * recorded first Pokémon, with only nulls after it, as Not seen; any other null as
 * not filled. The pickers hold their own picks while open (OpponentPicks' callers),
 * so a tick survives until the page reloads.
 */
export function picksFromStored(stored: readonly (number | null)[] | undefined, seen: number, open: boolean): Pick[] {
  const s = stored ?? [null, null, null]
  return [0, 1, 2].map((i) => {
    const v = s[i] ?? null
    if (v != null) return v
    return !open && i >= seen && s[0] != null && s.slice(i).every((x) => x == null) ? null : undefined
  })
}
