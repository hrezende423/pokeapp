import type { EncounterRow } from './areas'

/**
 * Repel trick: a species can appear against a lead of level L when its row's
 * level_max >= L (wild level below the lead is blocked). UNVERIFIED per game
 * (pret); the screen that uses this ships in slice 3. Range only, not re-weighted by chance.
 */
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
