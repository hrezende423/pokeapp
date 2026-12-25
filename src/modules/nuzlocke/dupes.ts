import { caughtEvents, deadIds, type EncounterEvent, type Run } from './model'

/** Evolution line of a species under the run's generation (chainForGeneration in the app). */
export type LineOf = (speciesId: number) => readonly number[]

/**
 * Dupes clause: the catch that blocks `speciesId`, or null. A line member counts
 * whether alive or dead, and the species itself too. Null when the rule is off.
 */
export function dupeBlock(run: Run, speciesId: number, lineOf: LineOf): EncounterEvent | null {
  if (!run.rules.dupesClause) return null
  const line = new Set(lineOf(speciesId))
  line.add(speciesId)
  return caughtEvents(run).find((e) => line.has(e.speciesId!)) ?? null
}

export function isDead(run: Run, caught: EncounterEvent): boolean {
  return deadIds(run).has(caught.id)
}
