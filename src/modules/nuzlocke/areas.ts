import type { EncounterEvent, Outcome, Run } from './model'
import { isWildMethod, lockedBy, type UnlockDef } from './unlocks'

/** The fields of an encounter row this module reads (public/data/encounters/<game>.json). */
export interface EncounterRow {
  species_id: number
  location_id: number
  location_area_id: number
  method: string
  chance: number
  level_min: number
  level_max: number
  conditions: string[]
}

/** One curated area (public/data/curated/nuzlocke-areas.json, per game). */
export interface AreaDef {
  id: string
  order: number
  name: string
  kind: 'route' | 'town' | 'dungeon' | 'island' | 'special'
  locationIds: number[]
  source: string
  verified: boolean
  hiddenReason?: string
}

interface CuratedRecord<S> {
  id: string
  generations?: Record<string, Record<string, S>>
}

/** Curated records -> this game's entries, id attached, in the file's order. */
export function curatedFor<S extends object>(
  records: readonly CuratedRecord<S>[],
  generation: number,
  game: string,
): (S & { id: string })[] {
  const out: (S & { id: string })[] = []
  for (const r of records) {
    const step = r.generations?.[String(generation)]?.[game]
    if (step) out.push({ ...step, id: r.id })
  }
  return out
}

/** Visible areas, in walkthrough order. */
export function orderedAreas(all: readonly AreaDef[]): AreaDef[] {
  return all.filter((a) => !a.hiddenReason).sort((a, b) => a.order - b.order)
}

/** The rows of one area: every location it merges. */
export function rowsForArea(rows: readonly EncounterRow[], area: AreaDef): EncounterRow[] {
  const ids = new Set(area.locationIds)
  return rows.filter((r) => ids.has(r.location_id))
}

export function groupRowsByArea(rows: readonly EncounterRow[], areas: readonly AreaDef[]): Map<string, EncounterRow[]> {
  const byLocation = new Map<number, AreaDef>()
  for (const a of areas) for (const id of a.locationIds) byLocation.set(id, a)
  const out = new Map<string, EncounterRow[]>(areas.map((a) => [a.id, []]))
  for (const r of rows) {
    const a = byLocation.get(r.location_id)
    if (a) out.get(a.id)!.push(r)
  }
  return out
}

export type AreaState = 'open' | Outcome

/** The starter: the run's first encounter, when it is a gift. */
export function starterId(run: Run): string | null {
  const first = run.events.find((e): e is EncounterEvent => e.type === 'encounter')
  return first && first.source === 'gift' ? first.id : null
}

/**
 * Events of this area that count as its first encounter: every kind (wild, gift, fossil,
 * static, trade, egg), except the starter while the exemption rule is on (owner, 2026-12-23).
 */
function firstEncounterEvents(run: Run, areaId: string): EncounterEvent[] {
  const starter = run.rules.exemptGiftsTradesStarter ? starterId(run) : null
  return run.events.filter((e): e is EncounterEvent => e.type === 'encounter' && e.area === areaId && e.id !== starter)
}

/** The event that spent this area's first encounter, if any. */
export const firstEncounter = (run: Run, areaId: string): EncounterEvent | undefined => firstEncounterEvents(run, areaId)[0]

export function areaState(run: Run, areaId: string): AreaState {
  const first = firstEncounter(run, areaId)
  return first ? first.outcome : 'open'
}

/** A source taken here that does not use the first encounter (the starter). */
export function areaHasExtra(run: Run, areaId: string): boolean {
  const counted = new Set<unknown>(firstEncounterEvents(run, areaId))
  return run.events.some((e) => e.type === 'encounter' && e.area === areaId && !counted.has(e))
}

/** Methods whose rows are a slot table: the chances of one floor/area add up to 100. */
export const PERCENT_METHODS: ReadonlySet<string> = new Set(['walk', 'old-rod', 'good-rod', 'super-rod', 'surf', 'rock-smash'])

/** One floor / room / side of an area (a PokeAPI location area), with its own rows and chances. */
export interface SubAreaView {
  id: number
  label: string
  rows: EncounterRow[]
}

/**
 * Short name of a location area inside its area: "Granite Cave (B1F)" -> "B1F", the plain
 * name -> "Main". `base` is the area's plain name ("Granite Cave"), `slug` the PokeAPI slug.
 */
export function subAreaLabel(display: string, slug: string, base: string): string {
  const up = (s: string) => (/^[a-z]?\d+f$/i.test(s) ? s.toUpperCase() : s.charAt(0).toUpperCase() + s.slice(1))
  const paren = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(display)
  if (paren) return /^(road|route) \d+$/i.test(paren[2]) ? up(paren[1]) : up(paren[2])
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(display)) {
    const b = base.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const rest = display.startsWith(b + '-') ? display.slice(b.length + 1) : display
    return up(rest.replace(/-/g, ' '))
  }
  void slug
  if (display.length > base.length && display.startsWith(base)) return up(display.slice(base.length).trim())
  return 'Main'
}

export interface MethodView {
  method: string
  rows: EncounterRow[]
  /** The rows split by location area, in location-area order (one entry when the area has no floors). */
  subs: { id: number; rows: EncounterRow[] }[]
  /** The unlock id still missing, or null when the method is open. */
  locked: string | null
  /** The first encounter for this method (or area) is already spent. */
  used: boolean
  wild: boolean
}

/** Display order of methods: how a run unlocks them, then the source kinds. Unknown methods sort last. */
const METHOD_ORDER = ['walk', 'old-rod', 'good-rod', 'super-rod', 'surf', 'rock-smash', 'seaweed', 'devon-scope', 'wailmer-pail', 'feebas-tile-fishing']
const methodRank = (m: string): number => {
  const i = METHOD_ORDER.indexOf(m)
  return i === -1 ? METHOD_ORDER.length : i
}

/** Rows of one area, grouped by method, each flagged locked/used, in METHOD_ORDER. */
export function areaMethods(
  run: Run,
  areaId: string,
  areaRows: readonly EncounterRow[],
  defs: readonly UnlockDef[],
): MethodView[] {
  const byMethod = new Map<string, EncounterRow[]>()
  for (const r of areaRows) {
    const list = byMethod.get(r.method)
    if (list) list.push(r)
    else byMethod.set(r.method, [r])
  }
  const events = firstEncounterEvents(run, areaId)
  const areaUsed = events.length > 0
  return [...byMethod.entries()]
    .sort(([a], [b]) => methodRank(a) - methodRank(b) || a.localeCompare(b))
    .map(([method, rows]) => ({
      method,
      rows,
      subs: [...new Set(rows.map((r) => r.location_area_id))]
        .sort((a, b) => a - b)
        .map((id) => ({ id, rows: rows.filter((r) => r.location_area_id === id) })),
      wild: isWildMethod(method),
      locked: lockedBy(method, defs, run.unlocks),
      used: run.rules.encounterMethodClause ? events.some((e) => e.method === method) : areaUsed,
    }))
}

export interface BoardSections {
  open: string[]
  waiting: string[]
  done: string[]
  /** No wild rows at all (gift-only towns and the like), nothing logged yet. */
  noWild: string[]
}

/**
 * open: a wild method is unlocked, has rows and its first encounter is not spent.
 * waiting: not open, but a locked wild method still has rows and its encounter is not spent.
 * done: everything else with wild rows, and a no-wild area once something is logged there
 * (a fossil in Rustboro). Pure over the log.
 */
export function boardSections(
  run: Run,
  areas: readonly AreaDef[],
  rowsByArea: ReadonlyMap<string, readonly EncounterRow[]>,
  defs: readonly UnlockDef[],
): BoardSections {
  const out: BoardSections = { open: [], waiting: [], done: [], noWild: [] }
  for (const a of areas) {
    const all = areaMethods(run, a.id, rowsByArea.get(a.id) ?? [], defs)
    const views = all.filter((m) => m.wild)
    if (views.length === 0) out[all.some((m) => m.used) ? 'done' : 'noWild'].push(a.id)
    else if (views.some((m) => !m.locked && !m.used)) out.open.push(a.id)
    else if (views.some((m) => m.locked && !m.used)) out.waiting.push(a.id)
    else out.done.push(a.id)
  }
  return out
}

/** The level range of one species across the rows given. */
export function levelRange(rows: readonly EncounterRow[], speciesId: number): [number, number] | null {
  const mine = rows.filter((r) => r.species_id === speciesId)
  if (!mine.length) return null
  return [Math.min(...mine.map((r) => r.level_min)), Math.max(...mine.map((r) => r.level_max))]
}

/** Total chance of a species at a method (rows of the same species can repeat per condition). */
export function chanceOf(rows: readonly EncounterRow[], speciesId: number): number {
  return rows.filter((r) => r.species_id === speciesId).reduce((s, r) => s + r.chance, 0)
}
