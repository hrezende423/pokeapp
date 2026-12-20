import { areaMethods, type AreaDef, type EncounterRow } from './areas'
import { dupeBlock, isDead, type LineOf } from './dupes'
import { caughtEvents, type Run } from './model'
import type { UnlockDef } from './unlocks'

export type SpeciesStatus =
  | { kind: 'caught'; eventId: string; area: string }
  | { kind: 'dead'; eventId: string; area: string }
  | { kind: 'blocked'; by: number; eventId: string }
  | { kind: 'available'; where: { area: string; method: string }[] }
  | { kind: 'locked'; unlock: string }
  | { kind: 'unavailable' }

/**
 * Where one species stands in this run. Order: caught/dead (the species itself),
 * blocked (a line member, dupes clause), available (an open method with its first
 * encounter unspent), locked (only behind an unticked unlock), unavailable.
 */
export function speciesStatus(
  run: Run,
  speciesId: number,
  areas: readonly AreaDef[],
  rowsByArea: ReadonlyMap<string, readonly EncounterRow[]>,
  defs: readonly UnlockDef[],
  lineOf: LineOf,
): SpeciesStatus {
  const own = caughtEvents(run).find((e) => e.speciesId === speciesId)
  if (own) return isDead(run, own) ? { kind: 'dead', eventId: own.id, area: own.area } : { kind: 'caught', eventId: own.id, area: own.area }
  const block = dupeBlock(run, speciesId, lineOf)
  if (block) return { kind: 'blocked', by: block.speciesId!, eventId: block.id }
  const where: { area: string; method: string }[] = []
  let locked: string | null = null
  for (const a of areas) {
    for (const m of areaMethods(run, a.id, rowsByArea.get(a.id) ?? [], defs)) {
      if (!m.wild || m.used || !m.rows.some((r) => r.species_id === speciesId)) continue
      if (m.locked) locked ??= m.locked
      else where.push({ area: a.id, method: m.method })
    }
  }
  if (where.length) return { kind: 'available', where }
  if (locked) return { kind: 'locked', unlock: locked }
  return { kind: 'unavailable' }
}
