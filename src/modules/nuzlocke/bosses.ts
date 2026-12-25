/** The fights a run is measured against: gym leaders, the Elite Four, the Champion, in play order. */
export interface TrainerLike {
  id: string
  name: string | null
  class_id: string
  party: { species_id: number; level: number }[]
  appearances: { order: number | null }[]
}

export interface Boss {
  id: string
  name: string
  kind: 'gym' | 'elite' | 'champion'
  party: { speciesId: number; level: number }[]
  /** The top level of the team: the level cap while this boss is next. */
  cap: number
}

const KIND: Record<string, Boss['kind']> = {
  TRAINER_CLASS_LEADER: 'gym',
  TRAINER_CLASS_ELITE_FOUR: 'elite',
  TRAINER_CLASS_CHAMPION: 'champion',
}

/** First-fight versions only (the rematch ids end _2 to _5), ordered by the walkthrough's place for each. */
export function bossesOf(trainers: readonly TrainerLike[]): Boss[] {
  return trainers
    .filter((t) => KIND[t.class_id] && !/_[2-9]$/.test(t.id))
    .sort((a, b) => (a.appearances[0]?.order ?? 1e9) - (b.appearances[0]?.order ?? 1e9))
    .map((t) => ({
      id: t.id,
      name: t.name ?? 'Unknown',
      kind: KIND[t.class_id],
      party: t.party.map((p) => ({ speciesId: p.species_id, level: p.level })),
      cap: Math.max(...t.party.map((p) => p.level)),
    }))
}

/** The boss after `beaten` wins, or null once the Champion is down. */
export const nextBoss = (bosses: readonly Boss[], beaten: number): Boss | null => bosses[beaten] ?? null

/** "Gym 3", "Elite Four", "Champion": the boss's place, counted among its own kind. */
export function bossKindLabel(bosses: readonly Boss[], at: number): string {
  const b = bosses[at]
  if (b.kind === 'gym') return `Gym ${bosses.slice(0, at + 1).filter((x) => x.kind === 'gym').length}`
  return b.kind === 'elite' ? 'Elite Four' : 'Champion'
}
