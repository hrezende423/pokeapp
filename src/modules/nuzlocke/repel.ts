import type { EncounterRow } from './areas'

/**
 * Repel trick: a species can appear against a lead of level L when its row's
 * level_max >= L (wild level below the lead is blocked). Range only, not re-weighted by chance.
 * VERIFIED for Emerald against pret/pokeemerald wild_encounter.c (2026-12-20): the lead is the
 * first party member that is not fainted and not an egg; walking, surfing and Rock Smash check
 * it, fishing does not. Other games are unverified (pokered, pokecrystal, pokeplatinum).
 */
export const REPEL_METHODS: ReadonlySet<string> = new Set(['walk', 'surf', 'rock-smash'])

export function repel(rows: readonly EncounterRow[], lead: number): { appears: number[]; blocked: number[] } {
  const max = new Map<number, number>()
  for (const r of rows) max.set(r.species_id, Math.max(max.get(r.species_id) ?? 0, r.level_max))
  const appears: number[] = []
  const blocked: number[] = []
  for (const [id, m] of max) (m >= lead ? appears : blocked).push(id)
  return { appears, blocked }
}

/** Lead level that leaves exactly `target`, or the species that overlap it. */
export function isolate(rows: readonly EncounterRow[], target: number): { lead: number } | { cannot: number[] } {
  const max = new Map<number, number>()
  for (const r of rows) max.set(r.species_id, Math.max(max.get(r.species_id) ?? 0, r.level_max))
  const t = max.get(target)
  if (t == null) return { cannot: [] }
  const overlap = [...max].filter(([id, m]) => id !== target && m >= t).map(([id]) => id)
  if (overlap.length) return { cannot: overlap }
  const next = Math.max(0, ...[...max].filter(([id]) => id !== target).map(([, m]) => m))
  return { lead: next + 1 }
}

export interface RepelLine {
  speciesId: number
  /** Lowest and highest wild level of the species at this method. */
  min: number
  max: number
  /** Levels that still get through the lead: max(min, lead)..max, or null when blocked. */
  through: [number, number] | null
}

/** Every species of the rows against a lead level, highest ceiling first. */
export function repelTable(rows: readonly EncounterRow[], lead: number): RepelLine[] {
  const by = new Map<number, { min: number; max: number }>()
  for (const r of rows) {
    const cur = by.get(r.species_id)
    by.set(r.species_id, { min: Math.min(cur?.min ?? 999, r.level_min), max: Math.max(cur?.max ?? 0, r.level_max) })
  }
  return [...by]
    .map(([speciesId, { min, max }]) => ({ speciesId, min, max, through: max >= lead ? ([Math.max(min, lead), max] as [number, number]) : null }))
    .sort((a, b) => b.max - a.max || a.speciesId - b.speciesId)
}
