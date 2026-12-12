/**
 * Run import: a recorded run, written as a text script or JSON, becomes a run
 * in the Challenge Tracker. PURE and UI-free (verify:frontier-tracker runs it in
 * Node); `import type` only from the loader, so it stays out of its chunk.
 *
 * WHAT IT READS (docs/frontier-run-script.md has the full format):
 *   Emerald's 7 facilities: a run + its battles (opponents, result, Dome pair,
 *     Factory drafts/swaps; Pyramid floors and Pike hallways through JSON).
 *   Trainer Hill / Trainer Tower: speed attempts (floors, time, date).
 *   Platinum and HG/SS: a facility's streak, best and prints.
 *
 * NEVER IMPORTED, ALWAYS DERIVED: Brains, symbols, the BP ledger. After the run
 * is added `applyRunScript` asks the model for the lines its sets propose.
 *
 * ALL OR NOTHING: any error in the file refuses the whole file (nothing written).
 * A run already in the tracker is SKIPPED (reported), never doubled: by its run
 * number when the file gives one, else by facility + format + level + battles.
 */

import type { FacilityId, FrontierData, FrontierFormat, LevelMode } from '../data'
import { newId, normaliseTracker, chronological, bpLinesForRun, deriveTracker, updateGen4Game, updateSpeedModes } from './model'
import type { Battle, Draft, Rental, Run, RunOutcome, Swap, TrackerDoc } from './model'
import { GEN4_FACILITY_ORDER, type Gen4FacilityId } from '../reference/gen4'
import { parseTime } from './speed'
import type { SpeedAttempt } from './speed'
import type { Gen4TrackerGame } from './model'

// ------------------------------------------------------------------ the parsed file

export type SpeciesResolver = (text: string) => number | null

interface BattleDraft {
  n: number
  result: 'W' | 'L'
  opponents: (number | null)[]
  pair?: number[]
  dropped?: 1 | 2 | 3 | null
  note?: string
  pyramid?: unknown
  pike?: unknown
}

export interface RunDraft {
  kind: 'run'
  facility: FacilityId
  format: FrontierFormat
  levelMode: LevelMode
  startedAt: string
  /** The run's number among its facility's runs, when the file says; used to spot a run already imported. */
  number?: number
  outcome?: RunOutcome
  endedAt?: string
  note?: string
  domeTeam?: number[]
  drafts: Draft[]
  swaps: Swap[]
  battles: BattleDraft[]
}

export interface SpeedDraft {
  kind: 'speed'
  facility: 'trainer-hill' | 'trainer-tower'
  mode: string
  attempts: { at: string; floors: number; timeCs: number }[]
}

export interface Gen4Draft {
  kind: 'gen4'
  game: Gen4TrackerGame
  facility: Gen4FacilityId
  streak: number
  best: number
  silver: boolean
  gold: boolean
}

export type Entry = RunDraft | SpeedDraft | Gen4Draft
export type ParseResult = { ok: true; entries: Entry[] } | { ok: false; errors: string[] }

const FACILITIES: readonly FacilityId[] = ['tower', 'dome', 'palace', 'arena', 'factory', 'pike', 'pyramid']
const FORMATS: readonly FrontierFormat[] = ['singles', 'doubles', 'multi', 'link-multi']
const OUTCOMES: readonly RunOutcome[] = ['ongoing', 'lost', 'retired', 'cleared']
const DATE = /^\d{4}-\d{2}-\d{2}$/
const isObj = (x: unknown): x is Record<string, unknown> => x != null && typeof x === 'object' && !Array.isArray(x)

const GEN4_GAME: Record<string, Gen4TrackerGame> = {
  platinum: 'platinum',
  pt: 'platinum',
  'heartgold-soulsilver': 'heartgold-soulsilver',
  hgss: 'heartgold-soulsilver',
}

/** Names as the dex prints them -> ids, ignoring case, spaces and punctuation ("Mr. Mime" = "mrmime"). `#445` and `445` are ids. */
export function makeResolver(species: { id: number; display_name: string }[]): SpeciesResolver {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const byName = new Map(species.map((s) => [norm(s.display_name), s.id]))
  const ids = new Set(species.map((s) => s.id))
  return (text) => {
    const t = text.trim()
    const id = /^#?(\d+)$/.exec(t)
    if (id) return ids.has(Number(id[1])) ? Number(id[1]) : null
    return byName.get(norm(t)) ?? null
  }
}

// ------------------------------------------------------------------ the text script

const UNKNOWN = new Set(['-', '?', '—', 'unknown'])

/** "A, B, C" (or "A B C" when every name is one word) -> parts. */
const parts = (s: string): string[] => {
  const t = s.trim()
  if (!t) return []
  const split = /[,/+]/.test(t) ? t.split(/\s*[,/+]\s*/) : t.split(/\s+/)
  return split.map((p) => p.trim()).filter(Boolean)
}

class Reader {
  errors: string[] = []
  resolve: SpeciesResolver
  constructor(resolve: SpeciesResolver) {
    this.resolve = resolve
  }
  err(where: string, msg: string): void {
    this.errors.push(`${where}: ${msg}`)
  }
  /** A species name/id, or null for unknown when `allowUnknown`; undefined (and an error) if unreadable. */
  species(text: unknown, where: string, allowUnknown = false): number | null | undefined {
    if (text === null || (typeof text === 'string' && UNKNOWN.has(text.trim().toLowerCase()))) {
      if (allowUnknown) return null
      this.err(where, 'an unknown ("-") is not allowed here')
      return undefined
    }
    const id = typeof text === 'number' ? (this.resolve(String(text)) ?? null) : typeof text === 'string' ? this.resolve(text) : null
    if (id == null) {
      this.err(where, `I don't know the species "${String(text)}"`)
      return undefined
    }
    return id
  }
  /** A rental: "Name" or "Name#setIndex". */
  rental(text: string, where: string): Rental | undefined {
    const m = /^(.*?)(?:#(\d+))?$/.exec(text.trim()) as RegExpExecArray
    const species = this.species(m[1], where)
    if (species == null) return undefined
    return m[2] != null ? { species, setIndex: Number(m[2]) } : { species }
  }
}

function parseText(text: string, r: Reader): Entry[] {
  const entries: Entry[] = []
  let run: RunDraft | null = null
  let speed: SpeedDraft | null = null
  const today = new Date()
  const defaultDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  let lineNo = 0
  for (const raw of text.split(/\r?\n/)) {
    lineNo++
    const line = raw.replace(/\s+#.*$/, '').replace(/^\s*#.*$/, '').trim()
    if (!line) continue
    const at = `line ${lineNo}`
    const head = /^([a-z0-9]+(?:\s+\d+)?)\s*:\s*(.*)$/i.exec(line)
    const key = head?.[1].toLowerCase().replace(/\s+/g, ' ')
    const val = head?.[2] ?? ''

    if (key === 'run') {
      speed = null
      const w = val.trim().split(/\s+/)
      const facility = w[0]?.toLowerCase() as FacilityId
      const format = (w[1]?.toLowerCase() ?? '') as FrontierFormat
      const levelMode = (w[2]?.toLowerCase() === 'lv50' ? 'lv50' : w[2]?.toLowerCase() === 'open' ? 'open' : '') as LevelMode
      const date = w[3] ?? defaultDate
      if (!FACILITIES.includes(facility)) r.err(at, `facility must be one of ${FACILITIES.join(', ')}`)
      else if (!FORMATS.includes(format)) r.err(at, `format must be one of ${FORMATS.join(', ')}`)
      else if (!levelMode) r.err(at, 'level must be lv50 or open')
      else if (!DATE.test(date)) r.err(at, 'date must be YYYY-MM-DD')
      else {
        run = { kind: 'run', facility, format, levelMode, startedAt: date, drafts: [], swaps: [], battles: [] }
        entries.push(run)
        continue
      }
      run = null
      continue
    }
    if (key === 'speed') {
      run = null
      const w = val.trim().split(/\s+/)
      const fac = w[0]?.toLowerCase()
      const facility = fac === 'hill' || fac === 'trainer-hill' ? 'trainer-hill' : fac === 'tower' || fac === 'trainer-tower' ? 'trainer-tower' : null
      const mode = w[1]
      if (!facility || !mode) r.err(at, 'speed: hill|tower <Mode> — e.g. "speed: hill Normal"')
      else {
        speed = { kind: 'speed', facility, mode, attempts: [] }
        entries.push(speed)
      }
      continue
    }
    if (key === 'gen4') {
      run = null
      speed = null
      const w = val.trim().toLowerCase().split(/\s+/)
      const game = GEN4_GAME[w[0] ?? '']
      const facility = w[1] as Gen4FacilityId
      const num = (name: string): number | undefined => {
        const i = w.indexOf(name)
        return i >= 0 && /^\d+$/.test(w[i + 1] ?? '') ? Number(w[i + 1]) : undefined
      }
      if (!game) r.err(at, 'gen4: platinum|hgss <facility> streak N best N [silver] [gold]')
      else if (!GEN4_FACILITY_ORDER.includes(facility)) r.err(at, `gen4 facility must be one of ${GEN4_FACILITY_ORDER.join(', ')}`)
      else {
        const streak = num('streak') ?? 0
        const best = num('best') ?? streak
        entries.push({ kind: 'gen4', game, facility, streak, best, silver: w.includes('silver'), gold: w.includes('gold') })
      }
      continue
    }

    if (speed) {
      const m = /^(\d+)\s+(\S+)(?:\s+(\d{4}-\d{2}-\d{2}))?$/.exec(line)
      if (!m) {
        r.err(at, 'a speed attempt is "floors time [date]", e.g. "15 12:03.45 2026-12-10"')
        continue
      }
      const t = parseTime(m[2])
      if ('error' in t) r.err(at, t.error)
      else speed.attempts.push({ at: m[3] ?? defaultDate, floors: Number(m[1]), timeCs: t.cs })
      continue
    }

    if (!run) {
      r.err(at, 'this line is outside any block: start with "run:", "speed:" or "gen4:"')
      continue
    }
    const battle = /^(\d+)\s+([WLwl])\b\s*(.*)$/.exec(line)
    if (battle) {
      const [segs0, ...extras] = battle[3].split('|')
      const opp = parts(segs0)
      if (opp.length !== 3) {
        r.err(at, `a battle lists exactly 3 opponents (use "-" for unknown), found ${opp.length}`)
        continue
      }
      const opponents = opp.map((o) => r.species(o, at, true))
      const b: BattleDraft = { n: Number(battle[1]), result: battle[2].toUpperCase() as 'W' | 'L', opponents: opponents as (number | null)[] }
      for (const ex of extras.map((e) => e.trim())) {
        const pair = /^pair\s+(.+)$/i.exec(ex)
        const dropped = /^dropped\s+([123])$/i.exec(ex)
        const note = /^note\s*:?\s*(.+)$/i.exec(ex)
        if (pair) b.pair = parts(pair[1]).map((p) => r.species(p, at) as number)
        else if (dropped) b.dropped = Number(dropped[1]) as 1 | 2 | 3
        else if (note) b.note = note[1]
        else r.err(at, `I can't read "${ex}": use "pair A + B", "dropped 1-3" or "note: …"`)
      }
      run.battles.push(b)
      continue
    }
    if (key === 'number') {
      if (/^\d+$/.test(val)) run.number = Number(val)
      else r.err(at, 'number: a whole number')
    } else if (key === 'outcome') {
      const o = val.trim().toLowerCase() as RunOutcome
      if (OUTCOMES.includes(o)) run.outcome = o
      else r.err(at, `outcome must be one of ${OUTCOMES.join(', ')}`)
    } else if (key === 'ended') {
      if (DATE.test(val.trim())) run.endedAt = val.trim()
      else r.err(at, 'ended: YYYY-MM-DD')
    } else if (key === 'note') run.note = val.trim()
    else if (key === 'dome') {
      const team = parts(val).map((p) => r.species(p, at) as number)
      if (team.length !== 3) r.err(at, 'dome: exactly 3 species')
      else run.domeTeam = team
    } else if (key?.startsWith('draft ')) {
      const rentals = parts(val).map((p) => r.rental(p, at) as Rental)
      if (rentals.length !== 3) r.err(at, 'a draft is exactly 3 rentals')
      else run.drafts.push({ atBattle: Number(key.slice(6)), rentals })
    } else if (key?.startsWith('swap ')) {
      const [o, i] = val.split('>').map((s) => s.trim())
      const out = o ? r.rental(o, at) : undefined
      const inn = i ? r.rental(i, at) : undefined
      if (!o || !i) r.err(at, 'a swap is "swap N: Out > In"')
      else if (out && inn) run.swaps.push({ atBattle: Number(key.slice(5)), out, in: inn })
    } else r.err(at, `I can't read "${line}"`)
  }
  return entries
}

// ------------------------------------------------------------------ the JSON script

function parseJson(raw: unknown, r: Reader): Entry[] {
  const entries: Entry[] = []
  if (!isObj(raw)) {
    r.err('file', 'expected a JSON object with "runs", "speed" and/or "gen4"')
    return entries
  }
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
  const spec = (x: unknown, where: string, unknownOk = false) => r.species(x, where, unknownOk)
  list(raw.runs).forEach((x, i) => {
    const at = `runs[${i}]`
    if (!isObj(x)) return r.err(at, 'not an object')
    const facility = x.facility as FacilityId
    const format = x.format as FrontierFormat
    const levelMode = x.levelMode as LevelMode
    if (!FACILITIES.includes(facility) || !FORMATS.includes(format) || !['lv50', 'open'].includes(levelMode))
      return r.err(at, 'needs a valid "facility", "format" and "levelMode" (lv50|open)')
    const startedAt = typeof x.startedAt === 'string' && DATE.test(x.startedAt) ? x.startedAt : undefined
    if (!startedAt) return r.err(at, '"startedAt" must be YYYY-MM-DD')
    const d: RunDraft = { kind: 'run', facility, format, levelMode, startedAt, drafts: [], swaps: [], battles: [] }
    if (typeof x.number === 'number') d.number = x.number
    if (OUTCOMES.includes(x.outcome as RunOutcome)) d.outcome = x.outcome as RunOutcome
    if (typeof x.endedAt === 'string' && DATE.test(x.endedAt)) d.endedAt = x.endedAt
    if (typeof x.note === 'string') d.note = x.note
    if (Array.isArray(x.dome)) d.domeTeam = x.dome.map((s, j) => spec(s, `${at}.dome[${j}]`) as number)
    const rental = (v: unknown, w: string): Rental | undefined => {
      if (isObj(v)) {
        const s = spec(v.species, w)
        return s == null ? undefined : typeof v.setIndex === 'number' ? { species: s, setIndex: v.setIndex } : { species: s }
      }
      return typeof v === 'string' ? r.rental(v, w) : (r.err(w, 'a rental is a name or {species,setIndex}'), undefined)
    }
    list(x.drafts).forEach((dr, j) => {
      if (!isObj(dr) || typeof dr.atBattle !== 'number') return r.err(`${at}.drafts[${j}]`, 'needs "atBattle" and 3 "rentals"')
      const rentals = list(dr.rentals).map((v, k) => rental(v, `${at}.drafts[${j}].rentals[${k}]`) as Rental)
      d.drafts.push({ atBattle: dr.atBattle, rentals })
    })
    list(x.swaps).forEach((s, j) => {
      if (!isObj(s) || typeof s.atBattle !== 'number') return r.err(`${at}.swaps[${j}]`, 'needs "atBattle", "out" and "in"')
      const out = rental(s.out, `${at}.swaps[${j}].out`)
      const inn = rental(s.in, `${at}.swaps[${j}].in`)
      if (out && inn) d.swaps.push({ atBattle: s.atBattle, out, in: inn })
    })
    list(x.battles).forEach((b, j) => {
      const w = `${at}.battles[${j}]`
      if (!isObj(b) || typeof b.n !== 'number' || (b.result !== 'W' && b.result !== 'L')) return r.err(w, 'needs "n" and "result" (W|L)')
      const opponents = list(b.opponents).map((o, k) => spec(o, `${w}.opponents[${k}]`, true) as number | null)
      const bd: BattleDraft = { n: b.n, result: b.result, opponents }
      if (isObj(b.dome)) {
        bd.pair = list(b.dome.pair).map((p, k) => spec(p, `${w}.dome.pair[${k}]`) as number)
        bd.dropped = b.dome.dropped === 1 || b.dome.dropped === 2 || b.dome.dropped === 3 ? b.dome.dropped : null
      }
      if (typeof b.note === 'string') bd.note = b.note
      if (b.pyramid !== undefined) bd.pyramid = b.pyramid
      if (b.pike !== undefined) bd.pike = b.pike
      d.battles.push(bd)
    })
    entries.push(d)
  })
  list(raw.speed).forEach((x, i) => {
    const at = `speed[${i}]`
    if (!isObj(x) || (x.facility !== 'trainer-hill' && x.facility !== 'trainer-tower') || typeof x.mode !== 'string')
      return r.err(at, 'needs "facility" (trainer-hill|trainer-tower), "mode" and "attempts"')
    const attempts = list(x.attempts).flatMap((a, j) => {
      if (!isObj(a) || typeof a.floors !== 'number' || typeof a.at !== 'string' || typeof a.time !== 'string') {
        r.err(`${at}.attempts[${j}]`, 'needs "at", "floors" and "time" (m:ss.cs)')
        return []
      }
      const t = parseTime(a.time)
      if ('error' in t) return (r.err(`${at}.attempts[${j}]`, t.error), [])
      return [{ at: a.at, floors: a.floors, timeCs: t.cs }]
    })
    entries.push({ kind: 'speed', facility: x.facility, mode: x.mode, attempts })
  })
  list(raw.gen4).forEach((x, i) => {
    const at = `gen4[${i}]`
    const game = isObj(x) ? GEN4_GAME[String(x.game)] : undefined
    if (!isObj(x) || !game || !GEN4_FACILITY_ORDER.includes(x.facility as Gen4FacilityId))
      return r.err(at, 'needs "game" (platinum|heartgold-soulsilver) and a valid "facility"')
    const streak = typeof x.streak === 'number' ? x.streak : 0
    entries.push({
      kind: 'gen4',
      game,
      facility: x.facility as Gen4FacilityId,
      streak,
      best: typeof x.best === 'number' ? x.best : streak,
      silver: x.silver === true,
      gold: x.gold === true,
    })
  })
  return entries
}

// ------------------------------------------------------------------ the emulator's run log

const todayIso = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * The emulator's run log ({"schema": "pokeapp-bf-runlog", "version": 1, "game": "emerald", "battles": [...]}):
 * a flat list of battles, each with its facility, format, level, number `n` and three opponent ids. A run is
 * the battles of one key from `n` = 1 up; the next `n` = 1 starts the next run. A "?" result is a battle
 * still under way: it is not logged (the run stays ongoing). The log has no date: runs start on the day of
 * the import. Every other field (`mons`, `streakBefore`, `emuFrame`, ...) is ignored.
 */
function parseRunlog(raw: Record<string, unknown>, r: Reader): Entry[] {
  if (raw.version !== 1) r.err('run log', `version ${String(raw.version)} is not supported (this reads version 1)`)
  if (raw.game !== 'emerald') r.err('run log', `game "${String(raw.game)}" is not supported (this reads emerald)`)
  const rows = Array.isArray(raw.battles) ? raw.battles : []
  const runs: RunDraft[] = []
  let cur: RunDraft | null = null
  rows.forEach((x, i) => {
    const at = `battles[${i}]`
    if (!isObj(x)) return r.err(at, 'not an object')
    const facility = x.facility as FacilityId
    const format = x.format as FrontierFormat
    const levelMode = x.levelMode as LevelMode
    const n = typeof x.n === 'number' && Number.isInteger(x.n) && x.n >= 1 ? x.n : undefined
    if (!FACILITIES.includes(facility) || !FORMATS.includes(format) || !['lv50', 'open'].includes(levelMode) || n == null)
      return r.err(at, 'needs a valid "facility", "format", "levelMode" and "n"')
    if (x.result !== 'W' && x.result !== 'L' && x.result !== '?') return r.err(at, '"result" must be W, L or ?')
    const opp = Array.isArray(x.opponents) ? x.opponents : []
    const opponents = opp.map((o) => (typeof o === 'number' && Number.isInteger(o) && o >= 1 ? o : null))
    if (opp.length !== 3) return r.err(at, '"opponents" must hold 3 species ids')
    const sameRun = cur && cur.facility === facility && cur.format === format && cur.levelMode === levelMode && n > (cur.battles.at(-1)?.n ?? 0) && n !== 1
    if (!sameRun) {
      cur = { kind: 'run', facility, format, levelMode, startedAt: todayIso(), drafts: [], swaps: [], battles: [] }
      runs.push(cur)
    }
    if (x.result === '?') (cur as RunDraft).outcome = 'ongoing'
    else (cur as RunDraft).battles.push({ n, result: x.result, opponents })
  })
  const done = runs.filter((d) => d.battles.length > 0)
  if (!done.length && !r.errors.length && rows.length)
    r.err('run log', `${rows.length === 1 ? 'its only battle is' : 'every battle is'} still under way ("?"): nothing finished to log yet. Import again once a battle ends.`)
  return done
}

/** A text script or a JSON file (a first "{" says JSON) -> entries, or every problem found. */
export function parseRunScript(text: string, resolve: SpeciesResolver): ParseResult {
  const r = new Reader(resolve)
  const t = text.replace(/^\uFEFF/, '').trim()
  let entries: Entry[]
  if (t.startsWith('{')) {
    let raw: unknown
    try {
      raw = JSON.parse(t)
    } catch (e) {
      return { ok: false, errors: [`Not valid JSON: ${(e as Error).message}`] }
    }
    entries = isObj(raw) && raw.schema === 'pokeapp-bf-runlog' ? parseRunlog(raw, r) : parseJson(raw, r)
  } else entries = parseText(t, r)
  if (!entries.length && !r.errors.length) r.err('file', 'nothing to import')
  for (const [i, e] of entries.entries()) if (e.kind === 'run') checkRun(e, `run ${i + 1} (${e.facility})`, r)
  return r.errors.length ? { ok: false, errors: r.errors } : { ok: true, entries }
}

/** What must hold inside one run, whatever the file's format. */
function checkRun(d: RunDraft, where: string, r: Reader): void {
  const bs = d.battles
  if (!bs.length && d.outcome !== 'ongoing') r.err(where, 'a run with no battles must be "outcome: ongoing"')
  bs.forEach((b, i) => {
    if (i > 0 && b.n <= bs[i - 1].n) r.err(where, `battle ${b.n}: numbers must increase`)
    if (b.result === 'L' && i < bs.length - 1) r.err(where, `battle ${b.n}: a loss ends the run, so it must be the last battle`)
    if (b.opponents.length !== 3) r.err(where, `battle ${b.n}: exactly 3 opponents`)
    if (b.pair && (b.pair.length !== 2 || d.facility !== 'dome')) r.err(where, `battle ${b.n}: "pair" is two species and only for the Dome`)
  })
  if (d.facility === 'dome' && d.domeTeam && d.domeTeam.length !== 3) r.err(where, 'dome team: exactly 3 species')
  const last = bs.at(-1)
  if (last?.result === 'L' && d.outcome && d.outcome !== 'lost') r.err(where, 'the last battle is a loss, so the outcome is "lost"')
  if (last?.result === 'W' && d.outcome === 'lost') r.err(where, 'outcome "lost" needs a lost last battle')
}

// ------------------------------------------------------------------ applying

export interface ImportLine {
  label: string
  status: 'added' | 'skipped' | 'error'
  detail: string
}

export interface ApplyResult {
  doc: TrackerDoc
  lines: ImportLine[]
}

const battleSig = (bs: { n: number; result: string; opponents: (number | null)[] }[]): string =>
  bs.map((b) => `${b.n}${b.result}${b.opponents.join('.')}`).join('|')

const toBattle = (runId: string, b: BattleDraft): Battle => ({
  id: newId('bat'),
  runId,
  n: b.n,
  opponents: b.opponents,
  result: b.result,
  ...(b.pair ? { dome: { pair: b.pair, dropped: b.dropped ?? null } } : {}),
  ...(b.note ? { note: b.note } : {}),
  ...(b.pyramid !== undefined ? { pyramid: b.pyramid as Battle['pyramid'] } : {}),
  ...(b.pike !== undefined ? { pike: b.pike as Battle['pike'] } : {}),
})

/**
 * Why the model's own reader would not keep this run and its battles, or null. The reader drops what it
 * cannot read, sometimes WITHOUT dropping the battle (a Pike hallway breaking a rule, a Pyramid trainer with
 * two species): each such loss is an error here, never a quiet one.
 */
function unreadable(run: Run, battles: Battle[]): string | null {
  const probe = normaliseTracker({ runs: [run], battles })
  const len = (x: unknown): number => (Array.isArray(x) ? x.length : 0)
  const lost = battles.filter((b) => {
    const kept = probe.battles.find((x) => x.n === b.n)
    if (!kept) return true
    if (b.pike !== undefined && !kept.pike) return true
    const py = b.pyramid as { trainers?: unknown; wild?: unknown; items?: unknown } | undefined
    return !!py && (len(py.trainers) !== kept.pyramid?.trainers.length || len(py.wild) !== kept.pyramid?.wild.length || len(py.items) !== kept.pyramid?.items.length)
  })
  if (lost.length) return `battle ${lost.map((b) => b.n).join(', ')}: its pyramid/pike detail does not read, or it breaks a rule of the game`
  return probe.runs.length === 1 ? null : 'the run does not read'
}

/**
 * Add what the file holds to `doc`. A run already there is skipped (by its
 * number when given, else by facility + format + level + battles). The BP
 * ledger gets the lines the app's own rules propose for the new runs' sets.
 */
export function applyRunScript(doc: TrackerDoc, entries: Entry[], fd: FrontierData, at: string): ApplyResult {
  let next = doc
  const lines: ImportLine[] = []
  for (const e of entries) {
    if (e.kind === 'run') {
      const label = `${e.facility} · ${e.format} · ${e.levelMode}${e.number != null ? ` · run ${e.number}` : ''}`
      const sameKey = (r: Run) => r.facility === e.facility && r.format === e.format && r.levelMode === e.levelMode
      const ofFacility = chronological(next.runs).filter((r) => r.facility === e.facility)
      const byNumber = e.number != null ? ofFacility[e.number - 1] : undefined
      if (byNumber && sameKey(byNumber)) {
        lines.push({ label, status: 'skipped', detail: `run ${e.number} is already in the tracker` })
        continue
      }
      const sigs = e.battles.map((b) => battleSig([b]))
      const sigsOf = (r: Run): string[] => next.battles.filter((b) => b.runId === r.id).sort((x, y) => x.n - y.n).map((b) => battleSig([b]))
      const startsWith = (long: string[], short: string[]): boolean => short.length <= long.length && short.every((x, i) => x === long[i])
      const twin = sigs.length ? next.runs.find((r) => sameKey(r) && startsWith(sigsOf(r), sigs)) : undefined
      if (twin) {
        lines.push({ label, status: 'skipped', detail: 'the tracker already has a run with these battles (or more of them)' })
        continue
      }
      // A log only grows: an ONGOING run whose battles are the start of the file's is the same run, taken further.
      const ext = sigs.length ? next.runs.find((r) => sameKey(r) && r.outcome === 'ongoing' && sigsOf(r).length > 0 && startsWith(sigs, sigsOf(r))) : undefined
      if (ext) {
        const fresh = e.battles.slice(sigsOf(ext).length).map((b) => toBattle(ext.id, b))
        const outcome: RunOutcome = e.outcome ?? (fresh.at(-1)?.result === 'L' ? 'lost' : 'ongoing')
        const grown: Run = { ...ext, outcome, ...(outcome !== 'ongoing' ? { endedAt: e.endedAt ?? at } : {}) }
        const why = unreadable(grown, fresh)
        if (why) {
          lines.push({ label, status: 'error', detail: why })
          continue
        }
        next = { ...next, runs: next.runs.map((r) => (r.id === ext.id ? grown : r)), battles: [...next.battles, ...fresh] }
        const done = new Set(next.bp.ledger.filter((l) => l.runId === ext.id).map((l) => l.set))
        const v = deriveTracker(next, fd).runs.get(ext.id)
        const more = (v ? bpLinesForRun(fd, v, at, () => newId('bp')) : []).filter((l) => !done.has(l.set))
        next = { ...next, bp: { ...next.bp, ledger: [...next.bp.ledger, ...more] } }
        lines.push({
          label,
          status: 'added',
          detail: `the run already in the tracker grew by ${fresh.length} battle${fresh.length === 1 ? '' : 's'}, ${outcome}${more.length ? `, ${more.length} BP line${more.length === 1 ? '' : 's'}` : ''}`,
        })
        continue
      }
      const runId = newId('run')
      const last = e.battles.at(-1)
      const outcome: RunOutcome = e.outcome ?? (last?.result === 'L' ? 'lost' : 'ongoing')
      const run: Run = {
        id: runId,
        facility: e.facility,
        format: e.format,
        levelMode: e.levelMode,
        startedAt: e.startedAt,
        outcome,
        ...(outcome !== 'ongoing' ? { endedAt: e.endedAt ?? e.startedAt } : {}),
        ...(e.note ? { note: e.note } : {}),
        ...(e.domeTeam ? { dome: { team: e.domeTeam } } : {}),
        ...(e.drafts.length ? { drafts: e.drafts } : {}),
        ...(e.swaps.length ? { swaps: e.swaps } : {}),
      }
      const battles = e.battles.map((b) => toBattle(runId, b))
      const why = unreadable(run, battles)
      if (why) {
        lines.push({ label, status: 'error', detail: why })
        continue
      }
      next = { ...next, runs: [...next.runs, run], battles: [...next.battles, ...battles] }
      const v = deriveTracker(next, fd).runs.get(runId)
      const ledger = v ? bpLinesForRun(fd, v, at, () => newId('bp')) : []
      next = { ...next, bp: { ...next.bp, ledger: [...next.bp.ledger, ...ledger] } }
      lines.push({
        label,
        status: 'added',
        detail: `${battles.length} battle${battles.length === 1 ? '' : 's'}, ${outcome}${ledger.length ? `, ${ledger.length} BP line${ledger.length === 1 ? '' : 's'}` : ''}`,
      })
    } else if (e.kind === 'speed') {
      const label = `${e.facility === 'trainer-hill' ? 'Trainer Hill' : 'Trainer Tower'} · ${e.mode}`
      let added = 0
      next = updateSpeedModes(next, e.facility, (modes) => {
        const have = modes[e.mode]?.attempts ?? []
        const fresh = e.attempts
          .filter((a) => !have.some((h) => h.at === a.at && h.floors === a.floors && h.timeCs === a.timeCs))
          .map((a): SpeedAttempt => ({ id: newId('att'), ...a }))
        added = fresh.length
        return { ...modes, [e.mode]: { ...modes[e.mode], attempts: [...have, ...fresh] } }
      })
      lines.push(
        added
          ? { label, status: 'added', detail: `${added} attempt${added === 1 ? '' : 's'}` }
          : { label, status: 'skipped', detail: 'those attempts are already logged' },
      )
    } else {
      const label = `${e.game === 'platinum' ? 'Platinum' : 'HeartGold/SoulSilver'} · ${e.facility}`
      let changed = false
      next = updateGen4Game(next, e.game, (g) => {
        const cur = g?.facilities?.[e.facility] ?? { streak: 0, best: 0 }
        const log = {
          ...cur,
          streak: e.streak,
          best: Math.max(cur.best, e.best, e.streak),
          ...(cur.silver || e.silver ? { silver: true } : {}),
          ...(cur.gold || e.gold ? { gold: true } : {}),
        }
        changed = JSON.stringify(log) !== JSON.stringify(cur)
        return { ...g, facilities: { ...g?.facilities, [e.facility]: log } }
      })
      lines.push(
        changed
          ? { label, status: 'added', detail: `streak ${e.streak}, best raised to at least ${Math.max(e.best, e.streak)}` }
          : { label, status: 'skipped', detail: 'already up to date' },
      )
    }
  }
  return { doc: next, lines }
}

// ------------------------------------------------------------------ importing into ONE run

/** The run number a file name carries: "run3", "run 3", "run-3", "run_3", "run#3" anywhere in it. */
export function runNumberOfFileName(name: string): number | null {
  const m = /run[\s_-]*#?(\d+)/i.exec(name)
  return m ? Number(m[1]) : null
}

/**
 * Replace ONE ongoing run's battles with the file's. The run is named by the page it is imported from
 * (`target`, a run id) or by the file's name (`number`, the run's position among its facility's runs, as the
 * tracker shows it); a name that disagrees with the page's run is refused. The file must hold exactly one run
 * of that run's facility, format and level. The run keeps its id and start date; a closed run is refused.
 * The BP ledger keeps its lines and gains those of newly finished sets.
 */
export function importIntoRun(doc: TrackerDoc, entries: Entry[], fd: FrontierData, at: string, pick: { target?: string; number: number | null }): ApplyResult {
  const fail = (label: string, detail: string): ApplyResult => ({ doc, lines: [{ label, status: 'error', detail }] })
  const runs = entries.filter((e): e is RunDraft => e.kind === 'run')
  if (runs.length !== entries.length) return fail('file', 'a run import takes a run only (no speed or Gen 4 entries)')
  let cur: Run | undefined
  let candidates = runs
  if (pick.target) {
    cur = doc.runs.find((r) => r.id === pick.target)
    if (!cur) return fail('run', 'that run is not in the tracker')
    const k = cur
    candidates = runs.filter((e) => e.facility === k.facility && e.format === k.format && e.levelMode === k.levelMode)
  } else {
    if (runs.length !== 1) return fail('file', `a file named for run ${pick.number} must hold one run, it holds ${runs.length}`)
    cur = chronological(doc.runs).filter((r) => r.facility === runs[0].facility)[(pick.number ?? 0) - 1]
    if (!cur) return fail(`${runs[0].facility} · run ${pick.number}`, `there is no ${runs[0].facility} run ${pick.number} in the tracker`)
  }
  const number = chronological(doc.runs).filter((r) => r.facility === cur.facility).indexOf(cur) + 1
  const label = `${cur.facility} · ${cur.format} · ${cur.levelMode} · run ${number}`
  if (pick.number != null && pick.number !== number) return fail(label, `the file name says run ${pick.number}, but this is run ${number}`)
  if (candidates.length !== 1) return fail(label, `the file must hold exactly one ${cur.facility} · ${cur.format} · ${cur.levelMode} run, it holds ${candidates.length}`)
  if (cur.outcome !== 'ongoing') return fail(label, 'this run is closed; only an ongoing run can be replaced from a file')
  const e = candidates[0]
  const last = e.battles.at(-1)
  const outcome: RunOutcome = e.outcome ?? (last?.result === 'L' ? 'lost' : 'ongoing')
  const run: Run = {
    ...cur,
    endedAt: undefined,
    outcome,
    ...(outcome !== 'ongoing' ? { endedAt: e.endedAt ?? at } : {}),
    ...(e.note ? { note: e.note } : {}),
    ...(e.domeTeam ? { dome: { ...cur.dome, team: e.domeTeam } } : {}),
    ...(e.drafts.length ? { drafts: e.drafts } : {}),
    ...(e.swaps.length ? { swaps: e.swaps } : {}),
  }
  const battles = e.battles.map((b) => toBattle(run.id, b))
  const why = unreadable(run, battles)
  if (why) return fail(label, why)
  let next: TrackerDoc = { ...doc, runs: doc.runs.map((r) => (r.id === run.id ? run : r)), battles: [...doc.battles.filter((b) => b.runId !== run.id), ...battles] }
  const done = new Set(next.bp.ledger.filter((l) => l.runId === run.id).map((l) => l.set))
  const v = deriveTracker(next, fd).runs.get(run.id)
  const more = (v ? bpLinesForRun(fd, v, at, () => newId('bp')) : []).filter((l) => !done.has(l.set))
  next = { ...next, bp: { ...next.bp, ledger: [...next.bp.ledger, ...more] } }
  const was = doc.battles.filter((b) => b.runId === run.id).length
  return {
    doc: next,
    lines: [{ label, status: 'added', detail: `replaced ${was} battle${was === 1 ? '' : 's'} with ${battles.length}, ${outcome}${more.length ? `, ${more.length} BP line${more.length === 1 ? '' : 's'}` : ''}` }],
  }
}
