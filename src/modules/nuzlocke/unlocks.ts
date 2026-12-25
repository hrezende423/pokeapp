import type { EncounterRow } from './areas'

/** One curated unlock (public/data/curated/nuzlocke-unlocks.json, per game). */
export interface UnlockDef {
  id: string
  label: string
  group: string
  methods: string[]
  requires: string[]
  where: string
  source: string
  verified: boolean
}

/**
 * Methods that are never gated: how the Pokémon is obtained, not a field move.
 * `walk` is always open. A constant, not curated (DESIGN.md).
 */
export const SOURCE_METHODS = new Set([
  'gift',
  'gift-egg',
  'static',
  'npc-trade',
  'roaming-grass',
  'roaming-water',
  'colosseum-bonus-disc-jpn',
])

/** The source kind a non-wild method logs as. */
export function sourceKindOf(method: string): 'gift' | 'static' | 'trade' | 'egg' | 'roamer' | 'wild' {
  if (method === 'gift') return 'gift'
  if (method === 'gift-egg') return 'egg'
  if (method === 'static') return 'static'
  if (method === 'npc-trade') return 'trade'
  if (method.startsWith('roaming')) return 'roamer'
  return 'wild'
}

export const isWildMethod = (method: string): boolean => !SOURCE_METHODS.has(method)

/** The unlock that opens `method`, or null when it needs none (walk, source kinds). */
export function unlockFor(method: string, defs: readonly UnlockDef[]): UnlockDef | null {
  return defs.find((d) => d.methods.includes(method)) ?? null
}

/** The id of the unlock still missing for `method`, or null when it is open. */
export function lockedBy(method: string, defs: readonly UnlockDef[], ticked: readonly string[]): string | null {
  const d = unlockFor(method, defs)
  return d && !ticked.includes(d.id) ? d.id : null
}

/** Per unlock: how many species and areas it would open (the Unlocks sheet's counts). */
export function unlockCounts(
  defs: readonly UnlockDef[],
  rowsByArea: ReadonlyMap<string, readonly EncounterRow[]>,
): Map<string, { species: number; areas: number }> {
  const out = new Map<string, { species: number; areas: number }>()
  for (const d of defs) {
    const species = new Set<number>()
    let areas = 0
    for (const rows of rowsByArea.values()) {
      const hit = rows.filter((r) => d.methods.includes(r.method))
      if (hit.length) areas++
      for (const r of hit) species.add(r.species_id)
    }
    out.set(d.id, { species: species.size, areas })
  }
  return out
}
