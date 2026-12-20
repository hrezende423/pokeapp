import { normaliseRules, PRESETS, type RuleSet } from './rules'

/**
 * The Nuzlocke document's pure model (docs/nuzlocke/DESIGN.md). A run is an
 * APPEND-ONLY event log; screens read projections (areas.ts, coverage.ts), so
 * toggling a rule never loses data. `area` is the curated area key, not a location id.
 */
export type Outcome = 'caught' | 'failed' | 'fled' | 'skipped'
export type SourceKind = 'wild' | 'gift' | 'static' | 'trade' | 'fossil' | 'egg' | 'roamer'

export type RunEvent =
  | {
      id: string
      at: string
      type: 'encounter'
      area: string
      outcome: Outcome
      speciesId?: number
      level?: number
      method?: string
      nickname?: string
      source?: SourceKind
      /** Soul Link: the partner's Pokémon, as typed (species and/or nickname). */
      partner?: string
    }
  | { id: string; at: string; type: 'death'; ref: string; area: string; cause?: string }
  | { id: string; at: string; type: 'badge'; n: number }
  | { id: string; at: string; type: 'party'; ref: string; slot: 'party' | 'box' }

export type EncounterEvent = Extract<RunEvent, { type: 'encounter' }>

export interface Run {
  id: string
  name: string
  /** Version id of the game, e.g. 'emerald'. A run's game is its own scope. */
  game: string
  createdAt: string
  status: 'ongoing' | 'failed' | 'completed'
  rules: RuleSet
  /** Unlock ids ticked: 'old-rod', 'surf', ... */
  unlocks: string[]
  events: RunEvent[]
}

export const NUZLOCKE_VERSION = 1

export interface NuzlockeDoc {
  schemaVersion: number
  activeId: string | null
  runs: Run[]
}

export const EMPTY_NUZLOCKE: NuzlockeDoc = { schemaVersion: NUZLOCKE_VERSION, activeId: null, runs: [] }

export function newId(prefix: string): string {
  const rnd =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${rnd}`
}

export function newRun(name: string, game: string, rules: RuleSet = PRESETS.standard, now = new Date()): Run {
  return {
    id: newId('run'),
    name: name.trim() || 'Nuzlocke run',
    game,
    createdAt: now.toISOString(),
    status: 'ongoing',
    rules,
    unlocks: [],
    events: [],
  }
}

export function activeRun(doc: NuzlockeDoc): Run | undefined {
  return doc.runs.find((r) => r.id === doc.activeId)
}

/** Append-only: a new event never edits an old one. */
export function withEvent(run: Run, event: RunEvent): Run {
  return { ...run, events: [...run.events, event] }
}

export function withUnlock(run: Run, unlockId: string, on: boolean): Run {
  const has = run.unlocks.includes(unlockId)
  if (on === has) return run
  return { ...run, unlocks: on ? [...run.unlocks, unlockId] : run.unlocks.filter((u) => u !== unlockId) }
}

export function updateRun(doc: NuzlockeDoc, id: string, fn: (r: Run) => Run): NuzlockeDoc {
  return { ...doc, runs: doc.runs.map((r) => (r.id === id ? fn(r) : r)) }
}

export function normaliseNuzlocke(raw: unknown): NuzlockeDoc {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<NuzlockeDoc>
  const runs = (Array.isArray(src.runs) ? src.runs : [])
    .filter((r): r is Run => !!r && typeof r === 'object' && typeof (r as Run).id === 'string')
    .map((r) => ({
      ...r,
      rules: normaliseRules(r.rules),
      unlocks: Array.isArray(r.unlocks) ? r.unlocks.filter((u) => typeof u === 'string') : [],
      events: Array.isArray(r.events) ? r.events : [],
      status: (r.status === 'failed' || r.status === 'completed' ? r.status : 'ongoing') as Run['status'],
    }))
  const activeId = runs.some((r) => r.id === src.activeId) ? (src.activeId as string) : (runs[0]?.id ?? null)
  return { schemaVersion: typeof src.schemaVersion === 'number' ? src.schemaVersion : NUZLOCKE_VERSION, activeId, runs }
}

/** Base keeps its identity; runs of `added` whose id is new are appended. */
export function mergeNuzlocke(base: NuzlockeDoc, added: NuzlockeDoc): NuzlockeDoc {
  const have = new Set(base.runs.map((r) => r.id))
  const runs = [...base.runs, ...added.runs.filter((r) => !have.has(r.id))]
  return { ...base, runs, activeId: base.activeId ?? runs[0]?.id ?? null }
}

export const isNuzlockeEmpty = (d: NuzlockeDoc): boolean => d.runs.length === 0

export function caughtEvents(run: Run): EncounterEvent[] {
  return run.events.filter((e): e is EncounterEvent => e.type === 'encounter' && e.outcome === 'caught' && e.speciesId != null)
}

export function deadIds(run: Run): Set<string> {
  return new Set(run.events.filter((e) => e.type === 'death').map((e) => (e as Extract<RunEvent, { type: 'death' }>).ref))
}

export const PARTY_SIZE = 6

/** Where each living catch sits: its last explicit party event, else the first six are the party. */
export function slotsOf(run: Run): Map<string, 'party' | 'box'> {
  const dead = deadIds(run)
  const explicit = new Map<string, 'party' | 'box'>()
  for (const e of run.events) if (e.type === 'party') explicit.set(e.ref, e.slot)
  const out = new Map<string, 'party' | 'box'>()
  let inParty = 0
  for (const e of caughtEvents(run)) {
    if (dead.has(e.id)) continue
    const slot = explicit.get(e.id) ?? (inParty < PARTY_SIZE ? 'party' : 'box')
    if (slot === 'party') inParty += 1
    out.set(e.id, slot)
  }
  return out
}

/** Moves a living catch between party and box; the party holds six at most. */
export function withSlot(run: Run, ref: string, slot: 'party' | 'box', event: { id: string; at: string }): Run {
  const slots = slotsOf(run)
  if (slots.get(ref) === undefined || slots.get(ref) === slot) return run
  if (slot === 'party' && [...slots.values()].filter((s) => s === 'party').length >= PARTY_SIZE) return run
  return withEvent(run, { ...event, type: 'party', ref, slot })
}

/** A death moves the catch to the graveyard; once dead it stays in the log (never twice). */
export function withDeath(run: Run, ref: string, area: string, cause: string | undefined, event: { id: string; at: string }): Run {
  if (deadIds(run).has(ref) || !caughtEvents(run).some((e) => e.id === ref)) return run
  return withEvent(run, { ...event, type: 'death', ref, area, cause: cause?.trim() || undefined })
}

/** Takes a death back. Refused while the No revives rule is on: the graveyard is one-way then. */
export function withRevive(run: Run, ref: string): Run {
  if (run.rules.reviveBan) return run
  return { ...run, events: run.events.filter((e) => !(e.type === 'death' && e.ref === ref)) }
}

/** Bosses beaten so far (8 gym leaders, the Elite Four, the Champion). */
export function bossesBeaten(run: Run): number {
  return run.events.filter((e) => e.type === 'badge').length
}

export function withBoss(run: Run, event: { id: string; at: string }): Run {
  return withEvent(run, { ...event, type: 'badge', n: bossesBeaten(run) + 1 })
}

/** Takes the newest boss back (a mis-tap). */
export function withoutBoss(run: Run): Run {
  const last = [...run.events].reverse().find((e) => e.type === 'badge')
  return last ? { ...run, events: run.events.filter((e) => e.id !== last.id) } : run
}
