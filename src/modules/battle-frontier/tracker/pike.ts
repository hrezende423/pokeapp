/**
 * The Battle Pike's hallway log: pure rules over the tracker document (model.ts)
 * and the odds tool's own math (tools/pike/pikeMath.ts). UI-free, so
 * verify:frontier-tracker runs them in Node. Lazy: only the tracker's own chunk
 * imports this file, never the eager trackerStore.
 *
 * A HALLWAY IS A BATTLE, logged at the room number the game counts (model.ts:
 * hallway k = room 2k, Lucy's = 28). Its result is W (the room was left, the next
 * hallway opens) or L (the run ended in it). The hallway being logged is the run's
 * `openHallway`, written at every tap; closing it goes through logBattle, the one
 * path that proposes BP lines and ends a run. Sources: docs/status/frontier-pike-tracker/sources.md.
 */

import type { FrontierData } from '../data'
import {
  ROOMS,
  ROOM_HINT,
  hintOdds,
  otherDoorOddsByHint,
  unhintedDoorOdds,
  type PikeHint,
  type PikeRoom,
  type PikeStatus,
  type RoomOdds,
} from '../../tools/pike/pikeMath'
import {
  brainAt,
  deriveTracker,
  logBattle,
  nextPikeN,
  pikeDoorChoice,
  pikeDraft,
  pikeProblem,
  pikeStateOf,
  type Battle,
  type OpenHallway,
  type PikeHallway,
  type PikeParty,
  type PikeRoomFound,
  type Run,
  type RunView,
  type TrackerDoc,
  type TrackerView,
} from './model'

/** Each challenge's first hallway: the party healed in the lobby, healing rooms off (sources.md). */
export const FRESH_PARTY: PikeParty = { aliveCount: 3, statusCount: 0, healingDisabled: true }

/** "Challenge 2 · door 3 of 7": the hallway's place, from its room number. */
export const hallwayLabel = (n: number): string => `Challenge ${Math.ceil(n / 14)} · door ${pikeDoorChoice(n)} of 7`

/** The win streak AT the hallway (the room behind it is entered at n - 1). */
export const hallwayStreak = (n: number): number => n - 2

/** Rooms a run can end in: a battle, the wild room, Lucy's. */
export const LOSABLE: readonly PikeRoomFound[] = ['single', 'hard', 'double', 'wild', 'brain']

const battlesOf = (doc: TrackerDoc, runId: string) => doc.battles.filter((b) => b.runId === runId)

// ------------------------------------------------------------------ the open hallway

/** The run's open hallway when it is the next one; otherwise an empty one at the next room number. */
export function openHallwayOf(run: Run, battles: { n: number }[]): OpenHallway {
  const n = nextPikeN(Math.max(0, ...battles.map((b) => b.n)))
  const o = run.openHallway
  return o && o.n === n ? o : { n, draft: {} }
}

/**
 * The party a hallway most likely starts with, as the game leaves it: fresh at a
 * challenge's first door; after a full heal or a won Hard battle the party is
 * healed (HealPlayerParty) and healing rooms go off; after a person, or a wild
 * room with nothing met, nothing changed; a status room adds its hits; any other
 * room may have hurt someone, so healing rooms come on. Only a default: the owner
 * corrects it with a tap.
 */
export function partyAt(battles: Pick<Battle, 'n' | 'result' | 'pike'>[], n: number): PikeParty {
  if (pikeDoorChoice(n) === 1) return FRESH_PARTY
  const prev = battles
    .filter((b) => b.n < n && b.pike)
    .sort((a, b) => a.n - b.n)
    .at(-1)
  const h = prev?.pike
  if (!h || !prev) return FRESH_PARTY
  if (h.room === 'heal-full' || (h.room === 'hard' && prev.result === 'W')) return FRESH_PARTY
  if (h.room === 'npc' || (h.room === 'wild' && !h.wild?.length)) return h.party
  if (h.room === 'status') {
    const statusCount = Math.min(h.party.aliveCount, h.party.statusCount + (h.status?.hit ?? 0))
    return { ...h.party, statusCount, healingDisabled: statusCount === 0 && h.party.healingDisabled }
  }
  return { ...h.party, healingDisabled: false }
}

/**
 * The hallway a draft describes: the party defaulted (partyAt), Lucy's room set when
 * she is due (derived, never typed), a heal count defaulted before her (0).
 */
export function hallwayOf(open: OpenHallway, battles: Pick<Battle, 'n' | 'result' | 'pike'>[], lucy: boolean): Partial<PikeHallway> {
  const d = open.draft
  const h: Partial<PikeHallway> = { ...d, party: d.party ?? partyAt(battles, open.n) }
  if (lucy) {
    h.room = 'brain'
    delete h.hint
    delete h.hintDoor
  }
  return h
}

/** A draft with a room chosen: the detail that belongs to another room is dropped. */
export function setRoom(d: Partial<PikeHallway>, room: PikeRoomFound): Partial<PikeHallway> {
  const out: Partial<PikeHallway> = { ...d, room }
  const battle = room === 'single' || room === 'hard' || room === 'double'
  const keepTrainers =
    battle && d.trainers && (room === 'double') === (d.room === 'double') && (d.room === 'single' || d.room === 'hard' || d.room === 'double')
  if (!keepTrainers) delete out.trainers
  if (room !== 'wild') delete out.wild
  if (room !== 'status') delete out.status
  if (room !== 'heal-part' && room !== 'brain') delete out.healed
  return out
}

/** A draft with the hint chosen (null = No hint): no hint, no hinted door. */
export function setHint(d: Partial<PikeHallway>, hint: PikeHint | null): Partial<PikeHallway> {
  const out = { ...d }
  if (hint) out.hint = hint
  else {
    delete out.hint
    delete out.hintDoor
  }
  return out
}

/** Change the open hallway of an ongoing Pike run (each tap is one call: it saves at once). */
export function editOpenHallway(doc: TrackerDoc, runId: string, fn: (o: OpenHallway) => OpenHallway): TrackerDoc {
  const run = doc.runs.find((r) => r.id === runId)
  if (!run || run.facility !== 'pike' || run.outcome !== 'ongoing') return doc
  const o = fn(openHallwayOf(run, battlesOf(doc, runId)))
  // Stored in the order normalise reads it back (model.ts pikeDraft): a round trip changes no byte.
  const next = { ...o, draft: pikeDraft(o.draft) }
  return { ...doc, runs: doc.runs.map((r) => (r.id === runId ? { ...r, openHallway: next } : r)) }
}

const isLucy = (doc: TrackerDoc, fd: FrontierData, runId: string, battleId: string | null, n: number): boolean => {
  const v = deriveTracker(doc, fd).runs.get(runId)
  if (!v) return false
  return battleId ? v.brains.has(battleId) : brainAt(fd, v.run, n, v.symbolsAtEnd) != null
}

/** Is Lucy behind every door of the run's open hallway (the loader, at the symbols held)? */
export const lucyDue = (doc: TrackerDoc, fd: FrontierData, runId: string, n: number): boolean => isLucy(doc, fd, runId, null, n)

export interface Closed {
  doc: TrackerDoc
  /** Why the hallway was refused (the document is unchanged), or null. */
  problem: string | null
}

/**
 * Close the open hallway: W (left the room, the next hallway opens) or L (the run
 * ended in it). Refused, with the reason and the document unchanged, when the
 * hallway is incomplete or could not have happened (model.ts pikeProblem).
 */
export function closeHallway(
  doc: TrackerDoc,
  fd: FrontierData,
  runId: string,
  result: 'W' | 'L',
  at: string,
  ids: { battle: string; line: string },
): Closed {
  const run = doc.runs.find((r) => r.id === runId)
  if (!run || run.facility !== 'pike' || run.outcome !== 'ongoing') return { doc, problem: null }
  const battles = battlesOf(doc, runId)
  const open = openHallwayOf(run, battles)
  const lucy = lucyDue(doc, fd, runId, open.n)
  const h = hallwayOf(open, battles, lucy)
  if (!h.door) return { doc, problem: 'Pick the door you took.' }
  if (!h.room) return { doc, problem: 'Pick the room you found behind it.' }
  const problem = pikeProblem(h as PikeHallway, { n: open.n, lucy })
  if (problem) return { doc, problem }
  if (result === 'L' && !LOSABLE.includes(h.room)) return { doc, problem: 'Only a battle, the wild room or Lucy can end the run.' }
  const entry = {
    opponents: lucy ? (open.opponents ?? [null, null, null]) : [null, null, null],
    result,
    pike: pikeDraft(h) as PikeHallway,
    ...(open.note?.trim() ? { note: open.note.trim() } : {}),
  }
  return { doc: logBattle(doc, fd, runId, entry, at, ids), problem: null }
}

/**
 * Replace a logged hallway (a saved one reopened). Its number and result stay; Lucy
 * stays Lucy. Refused like closeHallway when the new hallway could not have happened.
 */
export function editLoggedHallway(
  doc: TrackerDoc,
  fd: FrontierData,
  battleId: string,
  next: PikeHallway,
  extra: { opponents?: (number | null)[]; note?: string } = {},
): Closed {
  const b = doc.battles.find((x) => x.id === battleId)
  if (!b || !b.pike) return { doc, problem: null }
  const lucy = isLucy(doc, fd, b.runId, b.id, b.n)
  const problem = pikeProblem(next, { n: b.n, lucy })
  if (problem) return { doc, problem }
  if (b.result === 'L' && !LOSABLE.includes(next.room)) return { doc, problem: 'The run ended here: keep a battle, the wild room or Lucy.' }
  return {
    doc: {
      ...doc,
      battles: doc.battles.map((x) => {
        if (x.id !== battleId) return x
        const out: Battle = { ...x, pike: pikeDraft(next) as PikeHallway }
        if (extra.opponents) out.opponents = extra.opponents.slice(0, 3)
        if ('note' in extra) {
          if (extra.note?.trim()) out.note = extra.note.trim()
          else delete out.note
        }
        return out
      }),
    },
    problem: null,
  }
}

// ------------------------------------------------------------------ the odds tool's prefill

export type SlotCondition = 'healthy' | 'status' | 'fainted'

/** What the odds tool (#24) opens with for a hallway: its own inputs, in its own terms. */
export interface PikeOddsPrefill {
  healingDisabled: boolean
  slots: SlotCondition[]
  streak: number
  symbols: number
}

export function oddsPrefill(party: PikeParty, n: number, symbols: number): PikeOddsPrefill {
  const healthy = Math.max(0, party.aliveCount - party.statusCount)
  const slots: SlotCondition[] = [
    ...Array<SlotCondition>(healthy).fill('healthy'),
    ...Array<SlotCondition>(Math.max(0, party.statusCount)).fill('status'),
  ]
  while (slots.length < 3) slots.push('fainted')
  return { healingDisabled: party.healingDisabled, slots: slots.slice(0, 3), streak: hallwayStreak(n), symbols }
}

// ------------------------------------------------------------------ totals and insights

const zero = (): RoomOdds => Object.fromEntries(ROOMS.map((r) => [r, 0])) as RoomOdds

/**
 * What the door taken could have held, by the odds tool's math: the hinted door
 * -> the hinted room, given its category (hintOdds); another door -> the rest
 * (otherDoorOddsByHint); no hint -> the taken door is the hinted one a third of the
 * time (Random() % 3), otherwise an unhinted one (unhintedDoorOdds).
 */
export function expectedRoomOdds(h: PikeHallway): RoomOdds {
  const s = pikeStateOf(h.party)
  if (!h.hint) {
    const hinted = hintOdds(s)
    const other = unhintedDoorOdds(s)
    const out = zero()
    for (const r of ROOMS) out[r] = hinted[r] / 3 + (2 * other[r]) / 3
    return out
  }
  if (h.door !== h.hintDoor) return otherDoorOddsByHint(h.hint, s)
  const hinted = hintOdds(s)
  const cat = ROOMS.filter((r) => ROOM_HINT[r] === h.hint)
  const total = cat.reduce((t, r) => t + hinted[r], 0)
  const out = zero()
  if (total > 0) for (const r of cat) out[r] = hinted[r] / total
  return out
}

export interface PikeTotals {
  hallways: number
  /** Rooms cleared: the run's `wins` (two a hallway). */
  rooms: number
  byRoom: Record<PikeRoomFound, number>
  /** Trainer battles and Lucy: won / lost. */
  won: number
  lost: number
  /** Wild species met, most first. */
  wild: [number | null, number][]
  statusHits: Record<PikeStatus, number>
}

const pikeBattles = (v: Pick<RunView, 'battles'>) => v.battles.filter((b): b is Battle & { pike: PikeHallway } => !!b.pike)

export function pikeTotals(v: Pick<RunView, 'battles' | 'wins'>): PikeTotals {
  const byRoom = Object.fromEntries([...ROOMS, 'brain'].map((r) => [r, 0])) as Record<PikeRoomFound, number>
  const statusHits: Record<PikeStatus, number> = { toxic: 0, freeze: 0, paralysis: 0, sleep: 0, burn: 0 }
  const wild = new Map<number | null, number>()
  let won = 0
  let lost = 0
  const list = pikeBattles(v)
  for (const b of list) {
    const h = b.pike
    byRoom[h.room] += 1
    if (h.room === 'single' || h.room === 'hard' || h.room === 'double' || h.room === 'brain') {
      if (b.result === 'W') won += 1
      else lost += 1
    }
    for (const s of h.wild ?? []) wild.set(s, (wild.get(s) ?? 0) + 1)
    if (h.status) statusHits[h.status.kind] += h.status.hit
  }
  return {
    hallways: list.length,
    rooms: v.wins,
    byRoom,
    won,
    lost,
    wild: [...wild].sort((a, b) => b[1] - a[1] || (a[0] ?? 0) - (b[0] ?? 0)),
    statusHits,
  }
}

export interface RoomRow {
  room: PikeRoom
  observed: number
  /** Expected count: the sum, over the hallways, of the odds tool's chance of this room. */
  expected: number
}

export interface PikeInsights {
  /** Hallways counted (Lucy's left out: every door is hers). */
  hallways: number
  rooms: RoomRow[]
  /** The hinted door taken: how often it was a healing room / the wild room, observed and expected. */
  hinted: { taken: number; heal: number; wild: number; expectedHeal: number; expectedWild: number }
}

/** Across every Pike run: the rooms found next to the odds tool's expectation. */
export function pikeInsights(view: TrackerView): PikeInsights {
  const observed = zero()
  const expected = zero()
  const hinted = { taken: 0, heal: 0, wild: 0, expectedHeal: 0, expectedWild: 0 }
  let hallways = 0
  for (const v of view.ordered) {
    if (v.run.facility !== 'pike') continue
    for (const b of pikeBattles(v)) {
      const h = b.pike
      if (h.room === 'brain') continue
      hallways += 1
      observed[h.room] += 1
      const odds = expectedRoomOdds(h)
      for (const r of ROOMS) expected[r] += odds[r]
      if (h.hint && h.door === h.hintDoor) {
        hinted.taken += 1
        if (h.room === 'heal-full' || h.room === 'heal-part') hinted.heal += 1
        if (h.room === 'wild') hinted.wild += 1
        hinted.expectedHeal += odds['heal-full'] + odds['heal-part']
        hinted.expectedWild += odds.wild
      }
    }
  }
  return { hallways, rooms: ROOMS.map((room) => ({ room, observed: observed[room], expected: expected[room] })), hinted }
}
