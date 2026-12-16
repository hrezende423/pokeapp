import {
  IconArrowRight,
  IconBandage,
  IconBolt,
  IconChevronDown,
  IconChevronRight,
  IconDoor,
  IconHeartPlus,
  IconPaw,
  IconSkull,
  IconSwords,
  IconUser,
  IconUsers,
  IconX,
} from '@tabler/icons-react'
import { Fragment, useState, type ReactNode } from 'react'
import { useNav } from '../../nav/navContext'
import { ROOMS, statusTargets, type PikeRoom, type PikeStatus } from '../../tools/pike/pikeMath'
import { setPikePrefill } from '../../tools/pike/pikeHandoff'
import type { BrainAppearance, FrontierData, FrontierTrainer } from '../data'
import { speciesName } from '../names'
import { Joined, MonCell, MonSprite, Muted, Num } from '../parts'
import { OpponentPicks, SetSelect, SpeciesPicker, SymbolToggle } from './LogAdd'
import { picksFromStored } from './notSeen'
import { BrainCell, Opponents } from './LogParts'
import {
  brainAt,
  endRun,
  floorPoolArgs,
  newId,
  pikeDoorChoice,
  today,
  type Battle,
  type OpenHallway,
  type PikeDoor,
  type PikeHallway,
  type PikeMon,
  type PikeRoomFound,
  type PikeTrainer,
  type RunView,
  type TrackerView,
} from './model'
import {
  closeHallway,
  editLoggedHallway,
  editOpenHallway,
  expectedRoomOdds,
  hallwayLabel,
  hallwayOf,
  LOSABLE,
  oddsPrefill,
  openHallwayOf,
  partyAt,
  pikeInsights,
  pikeTotals,
  setRoom,
} from './pike'
import { pikeWildPool } from './pikeData'
import { trackerDocument } from './trackerStore'

/**
 * The Battle Pike's run: hallway by hallway, the hint, the door, the room found
 * and what happened in it, in as few taps as possible (the Pyramid panel's
 * pattern). Every tap on the open hallway saves at once (the run's `openHallway`);
 * "Next hallway" closes it into a Battle (pike.ts), refused with the reason when it
 * could not have happened. A logged hallway is reopened with Edit and saved whole.
 *
 * Replaces the logging row and the log rows of a Pike run only; every other
 * facility keeps its own (TrackerPage.tsx).
 */

const ROOM_LABEL: Record<PikeRoomFound, string> = {
  single: 'Single battle',
  'heal-full': 'Full heal',
  npc: 'A person, no battle',
  status: 'Status attack',
  'heal-part': 'Heal one or two',
  wild: 'Wild Pokémon',
  hard: 'Hard battle',
  double: 'Double battle',
  brain: 'Lucy',
}
const STATUS_LABEL: Record<PikeStatus, string> = {
  toxic: 'Toxic',
  freeze: 'Freeze',
  paralysis: 'Paralysis',
  sleep: 'Sleep',
  burn: 'Burn',
}
const STATUS_KINDS: readonly PikeStatus[] = ['toxic', 'freeze', 'paralysis', 'sleep', 'burn']
const DOORS: readonly PikeDoor[] = [1, 2, 3]
const DOOR_WORD: Record<PikeDoor, string> = { 1: 'Left', 2: 'Center', 3: 'Right' }

/** The room picker's short name and icon, in the owner's order (2026-12-08 mockup). */
const ROOM_SHORT: Record<PikeRoomFound, string> = {
  single: 'Single',
  'heal-full': 'Full Heal',
  'heal-part': 'Part Heal',
  npc: 'No Battle',
  status: 'Status',
  wild: 'Wild',
  double: 'Double',
  hard: 'Tough',
  brain: 'Lucy',
}
const ROOM_ICON: Record<PikeRoomFound, typeof IconSwords> = {
  single: IconSwords,
  'heal-full': IconHeartPlus,
  'heal-part': IconBandage,
  npc: IconUser,
  status: IconBolt,
  wild: IconPaw,
  double: IconUsers,
  hard: IconSkull,
  brain: IconSkull,
}
const ROOM_PICKER: readonly PikeRoom[] = ['single', 'double', 'hard', 'heal-full', 'heal-part', 'status', 'wild', 'npc']

const ids = () => ({ battle: newId('b'), line: newId('bp') })
const pct = (p: number) => `${Math.round(p * 1000) / 10}%`
const trainerText = (t: FrontierTrainer) => [t.className, t.name].filter(Boolean).join(' ') || t.key
const lucyWord = (b: BrainAppearance) => (b.repeat ? 'rematch' : b.symbol === 'gold' ? 'Gold' : 'Silver')

/** A one-tap choice: plain text, semibold when chosen (the Pyramid category's treatment). No fill, no border. */
function Choice({
  on,
  onClick,
  testId,
  title,
  children,
}: {
  on: boolean
  onClick: () => void
  testId: string
  title?: string
  children: ReactNode
}) {
  return (
    <button type="button" className="bf-pike-choice" aria-pressed={on} title={title} data-testid={testId} onClick={onClick}>
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ the hallway's steps (open or reopened) */

interface FormProps {
  data: FrontierData
  v: RunView
  n: number
  /** The hallway so far. */
  h: Partial<PikeHallway>
  lucy: BrainAppearance | null
  onChange: (d: Partial<PikeHallway>) => void
  opponents?: (number | null)[]
  onOpponents?: (o: (number | null)[]) => void
  tid: string
  /** The open hallway's Next hallway, at the right end of the door row. */
  next?: ReactNode
}

function HallwayForm({ data, v, n, h, lucy, onChange, opponents, onOpponents, tid, next }: FormProps) {
  // The chance behind the door taken: the odds tool's, at the party the game most likely left (partyAt).
  const odds = h.door ? expectedRoomOdds(h as PikeHallway, h.party ?? partyAt(v.battles, n)) : null
  return (
    <>
      <div className="bf-pike-doorrow" style={{ gridArea: 'door' }} data-layout="pike-door">
        <span className="bf-pike-group">
          {DOORS.map((d) => (
            <Choice key={d} on={h.door === d} testId={`${tid}door-${d}`} title={`Door ${d}`} onClick={() => onChange({ ...h, door: d })}>
              <IconDoor size={20} stroke={1.5} aria-hidden />
              {DOOR_WORD[d]}
            </Choice>
          ))}
        </span>
        {next}
      </div>
      {lucy ? (
        <p className="bf-pike-lucy" style={{ gridArea: 'room' }} data-layout="pike-room" data-testid={`${tid}lucy`}>
          Lucy waits behind every door ({lucyWord(lucy)}).
        </p>
      ) : (
        <div className="bf-pike-rooms" style={{ gridArea: 'room' }} data-layout="pike-room">
          {ROOM_PICKER.map((r) => {
            const Icon = ROOM_ICON[r]
            return (
              <Choice key={r} on={h.room === r} testId={`${tid}room-${r}`} title={ROOM_LABEL[r]} onClick={() => onChange(setRoom(h, r))}>
                <Icon size={20} stroke={1.5} aria-hidden />
                <span>{ROOM_SHORT[r]}</span>{' '}
                {odds && <span className="bf-mono bf-muted bf-pike-odds" title="The chance behind that door, from the odds tool">{odds[r] ? pct(odds[r]) : '–'}</span>}
              </Choice>
            )
          })}
        </div>
      )}
      <RoomDetail data={data} v={v} n={n} h={h} lucy={lucy} onChange={onChange} opponents={opponents} onOpponents={onOpponents} tid={tid} />
    </>
  )
}

/** What happened in the room: only the facts its room exposes (sources.md). */
function RoomDetail({ data, v, n, h, lucy, onChange, opponents, onOpponents, tid }: FormProps) {
  const room = lucy ? 'brain' : h.room
  const [more, setMore] = useState(false)
  if (!room) return null
  const wrap = (label: ReactNode, children: ReactNode) => (
    <div className="bf-pike-detail" style={{ gridArea: 'detail' }} data-layout="pike-detail" data-testid={`${tid}detail`}>
      <span className="bf-cap">{label}</span>
      {children}
    </div>
  )
  if (room === 'heal-full') return wrap('Full Heal', <Muted>Nothing to log.</Muted>)
  if (room === 'npc') return wrap('No Battle', <Muted>Nothing to log.</Muted>)
  if (room === 'heal-part')
    return wrap(
      'Part Heal',
      <span className="bf-pike-group">
        {[1, 2].map((k) => (
          <Choice key={k} on={h.healed === k} testId={`${tid}healed-${k}`} onClick={() => onChange({ ...h, healed: k })}>
            {k === 1 ? 'One healed' : 'Two healed'}
          </Choice>
        ))}
      </span>,
    )
  if (room === 'status') {
    // At most the door choice's targets (statusTargets), and the Pokémon free of a status when the party is known.
    const targets = statusTargets(pikeDoorChoice(n))
    const healthy = Math.min(targets, h.party ? Math.max(0, h.party.aliveCount - h.party.statusCount) : 3)
    const st = h.status
    return wrap(
      'Status',
      <div className="bf-pike-choices">
        <span className="bf-pike-group">
          {STATUS_KINDS.map((k) => (
            <Choice key={k} on={st?.kind === k} testId={`${tid}status-${k}`} onClick={() => onChange({ ...h, status: { kind: k, hit: st?.hit ?? Math.min(1, healthy) } })}>
              {STATUS_LABEL[k]}
            </Choice>
          ))}
        </span>
        <span className="bf-pike-group">
          {[0, 1, 2, 3].filter((k) => k <= healthy).map((k) => (
            <Choice key={k} on={st?.hit === k} testId={`${tid}hit-${k}`} onClick={() => onChange({ ...h, status: { kind: st?.kind ?? 'toxic', hit: k } })}>
              {k} hit{k === 1 ? '' : 's'}
            </Choice>
          ))}
        </span>
      </div>,
    )
  }
  if (room === 'wild') {
    const met = h.wild ?? []
    const pool = pikeWildPool(n)
    return wrap(
      <>Wild · met <span className="bf-mono">{met.length}</span></>,
      <div className="bf-pike-choices">
        <div className="bf-pyr-picks" data-layout="pike-wild-picks">
          {pool.map((id) => (
            <button key={id} type="button" className="bf-pyr-pick" title={`One more ${speciesName(id)} met`} data-testid={`${tid}wild-${id}`} onClick={() => onChange({ ...h, wild: [...met, id] })}>
              <MonSprite speciesId={id} />
              <span>{speciesName(id)}</span>
              {met.filter((x) => x === id).length ? <span className="bf-mono bf-muted">×{met.filter((x) => x === id).length}</span> : null}
            </button>
          ))}
        </div>
        {met.length ? (
          <ul className="bf-pyr-list" data-testid={`${tid}wild-list`}>
            {met.map((id, i) => (
              <li key={i} className="bf-pyr-entry">
                <span className="bf-pyr-what">
                  <MonCell speciesId={id ?? undefined} />
                </span>
                <span className="bf-pyr-acts">
                  <button type="button" className="bf-ghost bf-pyr-step" aria-label={`Remove encounter ${i + 1}`} title={`Remove encounter ${i + 1}`} data-testid={`${tid}wild-remove-${i}`} onClick={() => onChange({ ...h, wild: met.filter((_, j) => j !== i) })}>
                    <IconX size={20} stroke={1.5} aria-hidden />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="bf-cap">Tap one per encounter. Leave empty if none.</p>
        )}
      </div>,
    )
  }
  if (room === 'brain') {
    // Lucy battles a Single: her first always comes out, the 2nd and 3rd can go unseen.
    const picks = picksFromStored(opponents, 1)
    return wrap(
      'Lucy',
      <div className="bf-pike-choices">
        <span className="bf-pike-group">
          {[0, 1, 2].map((k) => (
            <Choice key={k} on={(h.healed ?? 0) === k} testId={`${tid}healed-${k}`} onClick={() => onChange({ ...h, healed: k })}>
              {k} healed
            </Choice>
          ))}
        </span>
        <div className="bf-pike-mons" data-layout="pike-lucy-team">
          <OpponentPicks
            values={picks}
            seen={1}
            onChange={(next) => onOpponents?.(next.map((p) => p ?? null))}
            label={(i) => `Lucy’s Pokémon ${i + 1}`}
            testId={(i) => `${tid}lucy-${i}`}
          />
        </div>
      </div>,
    )
  }
  // Single, Hard (one trainer, three Pokémon) or Double (two trainers, one each).
  const double = room === 'double'
  const shape = double ? [1, 1] : [3]
  const trainers: PikeTrainer[] = h.trainers ?? shape.map((k) => ({ mons: Array.from({ length: k }, () => ({})) }))
  const pool = data.trainerPoolForStreak(floorPoolArgs(v.run, n))
  const range = (pool.draws[room === 'hard' ? 1 : 0] ?? pool.draws[0]).idRange
  const inRange = data.trainers().filter((x) => x.id >= range.from && x.id <= range.to)
  const setMon = (ti: number, mi: number, patch: Partial<PikeMon>) =>
    onChange({
      ...h,
      trainers: trainers.map((t, i) =>
        i !== ti
          ? t
          : {
              ...t,
              mons: t.mons.map((m, j) => {
                if (j !== mi) return m
                const out: PikeMon = { ...m, ...patch }
                if ('setIndex' in patch && patch.setIndex == null) delete out.setIndex
                return out
              }),
            },
      ),
    })
  /**
   * "Not seen", on a Single or Hard trainer's 2nd and 3rd Pokémon only: the first
   * always comes out, a Double's two always do. Not seeing one means not seeing
   * the ones after it (the run ended first): ticking the 2nd ticks the 3rd, and
   * unticking the 3rd (it was seen) unticks the 2nd.
   */
  const setNotSeen = (mi: number, on: boolean) =>
    onChange({
      ...h,
      trainers: trainers.map((t, i) =>
        i !== 0
          ? t
          : {
              ...t,
              mons: t.mons.map((m, j) => {
                if (j === 0 || (on ? j < mi : j > mi)) return m
                const out: PikeMon = { ...m }
                if (on) out.species = null
                else delete out.species
                delete out.setIndex
                return out
              }),
            },
      ),
    })
  const setTrainerId = (ti: number, id: number | undefined) =>
    onChange({
      ...h,
      trainers: trainers.map((t, i) => {
        if (i !== ti) return t
        const out = { ...t }
        if (id == null) delete out.trainerId
        else out.trainerId = id
        return out
      }),
    })
  return wrap(
    double ? 'Two trainers, one Pokémon each' : 'The trainer’s three',
    <div className="bf-pike-choices">
      <div className="bf-pike-mons" data-layout="pike-trainer-mons">
        {trainers.flatMap((t, ti) =>
          t.mons.map((m, mi) => {
            const notSeen = m.species === null
            const picker = (
              <SpeciesPicker
                label={double ? `Trainer ${ti + 1}’s Pokémon` : `Pokémon ${mi + 1}`}
                value={m.species ?? undefined}
                allowUnknown={false}
                disabled={notSeen}
                testId={`${tid}mon-${ti}-${mi}`}
                onChange={(id) => setMon(ti, mi, { species: id })}
              />
            )
            if (double || mi === 0) return <Fragment key={`${ti}-${mi}`}>{picker}</Fragment>
            return (
              <div key={`${ti}-${mi}`} className="bf-pike-mon" data-layout="pike-trainer-mon">
                {picker}
                <SymbolToggle
                  label="Not seen"
                  on={notSeen}
                  testId={`${tid}mon-${ti}-${mi}-not-seen`}
                  onClick={() => setNotSeen(mi, !notSeen)}
                />
              </div>
            )
          }),
        )}
      </div>
      <span className="bf-cap">
        <button type="button" className="bf-link bf-pyr-disclose" aria-expanded={more} data-testid={`${tid}trainer-more`} onClick={() => setMore(!more)}>
          {more ? <IconChevronDown size={20} stroke={1.5} aria-hidden /> : <IconChevronRight size={20} stroke={1.5} aria-hidden />}
          More: the trainer{double ? 's' : ''} and the sets (optional)
        </button>
      </span>
      {more && (
        <div className="bf-pike-more" data-layout="pike-trainer-more">
          {trainers.map((t, ti) => (
            <Fragment key={ti}>
              <label className="bf-field">
                <span className="bf-cap">
                  {double ? `Trainer ${ti + 1}` : 'Trainer'} (optional): ids {range.from}–{range.to} here
                </span>
                <select className="bf-uf" data-testid={`${tid}trainer-${ti}-id`} value={t.trainerId ?? ''} onChange={(e) => setTrainerId(ti, e.target.value === '' ? undefined : Number(e.target.value))}>
                  <option value="">Not recorded</option>
                  {inRange.map((x) => (
                    <option key={x.id} value={x.id}>
                      #{x.id} · {trainerText(x)}
                    </option>
                  ))}
                </select>
              </label>
              {t.mons.map((m, mi) => (
                <SetSelect
                  key={mi}
                  data={data}
                  species={m.species ?? undefined}
                  levelMode={v.run.levelMode}
                  value={m.setIndex}
                  testId={`${tid}set-${ti}-${mi}`}
                  onChange={(s) => setMon(ti, mi, { setIndex: s })}
                />
              ))}
            </Fragment>
          ))}
        </div>
      )}
    </div>,
  )
}

/* ------------------------------------------------------------------ the open hallway */

export function PikeAdd({ data, v }: { data: FrontierData; v: RunView }) {
  const { setModule } = useNav()
  const open = openHallwayOf(v.run, v.battles)
  const { n } = open
  const lucy = brainAt(data, v.run, n, v.symbolsAtEnd)
  const h = hallwayOf(open, !!lucy)
  const [problem, setProblem] = useState<string | null>(null)
  const [retiring, setRetiring] = useState(false)
  const save = (fn: (o: OpenHallway) => OpenHallway) => {
    setProblem(null)
    trackerDocument.update((d) => editOpenHallway(d, v.run.id, fn))
  }
  const close = (result: 'W' | 'L') => {
    let refused: string | null = null
    trackerDocument.update((d) => {
      const out = closeHallway(d, data, v.run.id, result, today(), ids())
      refused = out.problem
      return out.doc
    })
    setProblem(refused)
  }
  const losable = h.room != null && LOSABLE.includes(h.room)
  const areas = ['head', 'door', 'room', ...(h.room ? ['detail'] : []), ...(problem ? ['problem'] : []), 'actions']
  return (
    <div className="bf-pike bf-pyr-open" style={{ gridTemplateAreas: areas.map((a) => `'${a}'`).join(' ') }} data-layout="pike-add" data-testid="pike-add">
      <header className="bf-pyr-head" style={{ gridArea: 'head' }} data-layout="pike-head">
        <p className="bf-sec" style={{ gridArea: 'title' }}>
          Hallway <span data-testid="pike-hallway-n">{n / 2}</span>
        </p>
        <span className="bf-muted" style={{ gridArea: 'label' }} data-testid="pike-hallway-label">
          {hallwayLabel(n)} · room {n}{' '}
          <span className="bf-cap">
            <button
              type="button"
              className="bf-link"
              title="Open the Battle Pike room odds tool on this hallway"
              data-testid="pike-odds-link"
              onClick={() => {
                const p = oddsPrefill(h.party ?? partyAt(v.battles, n), n, v.symbolsAtEnd)
                setPikePrefill(p)
                setModule('tool-pike')
              }}
            >
              Odds
            </button>
          </span>
        </span>
      </header>
      <HallwayForm
        data={data}
        v={v}
        n={n}
        h={h}
        lucy={lucy}
        tid="pike-"
        next={
          <button type="button" className="bf-ghost bf-pike-next" title="Left the room: the next hallway opens" data-testid="pike-next" onClick={() => close('W')}>
            Next hallway
            <IconArrowRight size={20} stroke={1.5} aria-hidden />
          </button>
        }
        onChange={(d) => save((o) => ({ ...o, draft: d }))}
        opponents={open.opponents}
        onOpponents={(o) => save((x) => ({ ...x, opponents: o }))}
      />
      {problem && (
        <p className="bf-pike-problem" role="alert" style={{ gridArea: 'problem' }} data-layout="pike-problem" data-testid="pike-problem">
          {problem}
        </p>
      )}
      <div className="bf-pyr-actions bf-pike-actions" style={{ gridArea: 'actions' }} data-layout="pike-actions">
        <span className="bf-actions bf-pike-end" style={{ gridArea: 'retire' }}>
          {losable && (
            <button type="button" className="bf-ghost" title="The run ends in this room" data-testid="pike-lost" onClick={() => close('L')}>
              {lucy ? 'Lost to Lucy' : 'Lost here'}
            </button>
          )}
          <span className="bf-cap bf-retire">
            <button
              type="button"
              className="bf-link"
              data-testid="run-retire"
              onClick={() => (retiring ? trackerDocument.update((d) => endRun(d, v.run.id, 'retired', today())) : setRetiring(true))}
            >
              {retiring ? 'Confirm: end this run as retired' : 'Retire the run'}
            </button>
          </span>
        </span>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ the hallway log */

function Detail({ b }: { b: Battle }) {
  const h = b.pike
  if (!h) return <Muted>Logged before the hallway log</Muted>
  if (h.room === 'brain')
    return (
      <span className="bf-pike-met">
        <Opponents ids={b.opponents} /> <Muted>· {h.healed ?? 0} healed before her</Muted>
      </span>
    )
  if (h.trainers) {
    const mons = h.trainers.flatMap((t) => t.mons)
    const unseen = mons.filter((m) => m.species === null).length
    return (
      <span className="bf-pike-met">
        {mons.map((m, i) => (m.species != null ? <MonCell key={i} speciesId={m.species} /> : null))}
        {unseen > 0 && <Muted>{unseen} not seen</Muted>}
      </span>
    )
  }
  if (h.room === 'wild')
    return h.wild?.length ? (
      <span className="bf-pike-met">
        {h.wild.map((s, i) => (
          <MonCell key={i} speciesId={s ?? undefined} />
        ))}
      </span>
    ) : (
      <Muted>None met</Muted>
    )
  if (h.status) return <span>{`${STATUS_LABEL[h.status.kind]} ×${h.status.hit}`}</span>
  if (h.room === 'heal-part' && h.healed) return <span>{h.healed} healed</span>
  return <Muted>—</Muted>
}


export function PikeLog({ data, v }: { data: FrontierData; v: RunView }) {
  const [editing, setEditing] = useState<string | null>(null)
  const cols = 5
  const row = (b: Battle) => {
    const h = b.pike
    const brain = v.brains.get(b.id)
    return (
      <Fragment key={b.id}>
        <tr data-battle-n={b.n}>
          <td className="bf-r bf-mono">{b.n}</td>
          <td title={h ? `Door ${h.door} · ${DOOR_WORD[h.door]}` : undefined}>{h ? DOOR_WORD[h.door][0] : '—'}</td>
          <td className="bf-nw" data-testid={`hallway-${b.n}-room`}>
            {brain ? (
              <BrainCell data={data} facility="pike" b={brain} opponents={b.opponents} />
            ) : h ? (
              <span className="bf-pike-found">
                {(() => {
                  const Icon = ROOM_ICON[h.room]
                  return <Icon size={20} stroke={1.5} aria-hidden />
                })()}
                {ROOM_SHORT[h.room]}
              </span>
            ) : (
              '—'
            )}
          </td>
          <td data-testid={`hallway-${b.n}-detail`}>
            <Detail b={b} />
            {b.result === 'L' && <Muted> · Lost</Muted>}
            {brain && b.result === 'W' && <Muted> · Won</Muted>}
            {b.note && <span className="bf-cap bf-note">{b.note}</span>}
          </td>
          <td>
            {h && (
              <button type="button" className="bf-link" aria-expanded={editing === b.id} data-testid={`hallway-${b.n}-edit`} onClick={() => setEditing(editing === b.id ? null : b.id)}>
                {editing === b.id ? 'Close' : 'Edit'}
              </button>
            )}
          </td>
        </tr>
        {editing === b.id && h && (
          <tr className="bf-lookup-row" data-testid={`hallway-${b.n}-edit-row`}>
            <td colSpan={cols}>
              <HallwayEditor data={data} v={v} b={b} h={h} onDone={() => setEditing(null)} />
            </td>
          </tr>
        )}
      </Fragment>
    )
  }
  return (
    <section className="bf-pike-logsec" data-layout="run-log" data-testid="run-log">
      <p className="bf-sec">Hallway log</p>
      <div className="bf-tw">
        <table className="bf-t bf-log bf-pike-log">
          <thead>
            <tr>
              <th className="bf-r">Rm</th>
              <th>Door</th>
              <th>Found</th>
              <th>Details</th>
              <th aria-label="Edit" />
            </tr>
          </thead>
          <tbody>
            {[...v.battles].reverse().map((b, i, list) => {
              const c = Math.ceil(b.n / 14)
              const newChallenge = !i || Math.ceil(list[i - 1].n / 14) !== c
              return (
                <Fragment key={b.id}>
                  {newChallenge && (
                    <tr className="bf-pike-chrow">
                      <td colSpan={cols}>Challenge {c}</td>
                    </tr>
                  )}
                  {row(b)}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      {!v.battles.length && <p className="bf-cap">No hallway logged yet.</p>}
      <PikeRunTotals v={v} />
    </section>
  )
}

/** A logged hallway reopened: the same steps on a copy, saved whole (and checked) with Save. */
function HallwayEditor({ data, v, b, h, onDone }: { data: FrontierData; v: RunView; b: Battle; h: PikeHallway; onDone: () => void }) {
  const [draft, setDraft] = useState<Partial<PikeHallway>>(h)
  const [opponents, setOpponents] = useState<(number | null)[]>(b.opponents)
  const [problem, setProblem] = useState<string | null>(null)
  const lucy = v.brains.get(b.id) ?? null
  const tid = `hallway-${b.n}-`
  const areas = ['head', 'door', 'room', ...(draft.room ? ['detail'] : []), ...(problem ? ['problem'] : []), 'actions']
  const save = () => {
    let refused: string | null = null
    trackerDocument.update((d) => {
      const out = editLoggedHallway(d, data, b.id, draft as PikeHallway, { opponents: lucy ? opponents : undefined })
      refused = out.problem
      return out.doc
    })
    setProblem(refused)
    if (!refused) onDone()
  }
  return (
    <div className="bf-pike" style={{ gridTemplateAreas: areas.map((a) => `'${a}'`).join(' ') }} data-layout="hallway-edit" data-testid={`${tid}editor`}>
      <header className="bf-pyr-head" style={{ gridArea: 'head' }} data-layout="pike-head">
        <p className="bf-sec">Edit hallway {b.n / 2}</p>
        <span className="bf-cap">Save checks it as the hallway closing does; it stays {b.result === 'W' ? 'cleared' : 'lost'}.</span>
      </header>
      <HallwayForm data={data} v={v} n={b.n} h={draft} lucy={lucy} tid={tid} onChange={(d) => { setProblem(null); setDraft(d) }} opponents={opponents} onOpponents={setOpponents} />
      {problem && (
        <p className="bf-pike-problem" role="alert" style={{ gridArea: 'problem' }} data-layout="pike-problem" data-testid={`${tid}problem`}>
          {problem}
        </p>
      )}
      <div className="bf-pyr-actions bf-pike-actions" style={{ gridArea: 'actions' }} data-layout="pike-actions">
        <span className="bf-actions bf-pike-end" style={{ gridArea: 'retire' }}>
          <button type="button" className="bf-ghost" data-testid={`${tid}save`} onClick={save}>
            Save
          </button>
          <button type="button" className="bf-ghost" data-testid={`${tid}cancel`} onClick={onDone}>
            Cancel
          </button>
        </span>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ totals, the run head, home */

const plural = (n: number, one: string, many = `${one}s`) => (
  <>
    <Num n={n} /> {n === 1 ? one : many}
  </>
)

/** "7 hallways · 3 battles won, 0 lost": the run's totals (rooms cleared are in the run's facts). */
export function PikeTotalsLine({ v }: { v: RunView }) {
  const t = pikeTotals(v)
  return (
    <span className="bf-pyr-totals" data-layout="run-totals" data-testid="run-totals">
      <Joined
        sep=" · "
        items={[
          <Fragment key="h">{plural(t.hallways, 'hallway')}</Fragment>,
          <Fragment key="w">
            {plural(t.won, 'battle')} won, <Num n={t.lost} /> lost
          </Fragment>,
        ]}
      />
    </span>
  )
}

/** The run's totals: rooms by type, battles won and lost, wild species, status hits. */
function PikeRunTotals({ v }: { v: RunView }) {
  const t = pikeTotals(v)
  if (!t.hallways) return null
  const statusRows = STATUS_KINDS.filter((k) => t.statusHits[k] > 0)
  return (
    <div className="bf-three bf-pike-totals" data-layout="pike-totals" data-testid="pike-totals">
      <div style={{ gridArea: 'a' }} data-layout="pike-totals-rooms">
        <p className="bf-sec">Rooms by type</p>
        <table className="bf-t" data-testid="pike-totals-rooms">
          <tbody>
            {([...ROOMS, 'brain'] as PikeRoomFound[])
              .filter((r) => t.byRoom[r] > 0)
              .map((r) => (
                <tr key={r} data-room={r}>
                  <td>{ROOM_LABEL[r]}</td>
                  <td className="bf-r bf-mono">{t.byRoom[r]}</td>
                </tr>
              ))}
          </tbody>
        </table>
        <p className="bf-cap" data-testid="pike-totals-wl">
          Battles: {t.won} won, {t.lost} lost
        </p>
      </div>
      <div style={{ gridArea: 'b' }} data-layout="pike-totals-wild">
        <p className="bf-sec">Wild Pokémon met</p>
        {t.wild.length ? (
          <table className="bf-t bf-pyr-ins" data-testid="pike-totals-wild">
            <tbody>
              {t.wild.map(([id, k]) => (
                <tr key={id ?? 'unknown'}>
                  <td>
                    <MonCell speciesId={id ?? undefined} />
                  </td>
                  <td className="bf-r bf-mono">{k}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="bf-cap">None yet</p>
        )}
      </div>
      <div style={{ gridArea: 'c' }} data-layout="pike-totals-status">
        <p className="bf-sec">Status hits</p>
        {statusRows.length ? (
          <table className="bf-t" data-testid="pike-totals-status">
            <tbody>
              {statusRows.map((k) => (
                <tr key={k}>
                  <td>{STATUS_LABEL[k]}</td>
                  <td className="bf-r bf-mono">{t.statusHits[k]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="bf-cap">None yet</p>
        )}
      </div>
    </div>
  )
}

/** Home, once there is a Pike run: the rooms found next to the odds tool's expectation, and the hinted door. */
export function PikeInsights({ view }: { view: TrackerView }) {
  const ins = pikeInsights(view)
  const share = (x: number) => (ins.hallways ? pct(x / ins.hallways) : '–')
  return (
    <section className="bf-pike-ins" data-layout="insight-pike" data-testid="insight-pike">
      <div data-layout="insight-pike-rooms">
        <p className="bf-sec">
          Pike: rooms found, <Num n={ins.hallways} /> hallway{ins.hallways === 1 ? '' : 's'} (Lucy’s left out)
        </p>
        {ins.hallways ? (
          <table className="bf-t" data-testid="insight-pike-rooms">
            <thead>
              <tr>
                <th>Room</th>
                <th className="bf-r">Found</th>
                <th className="bf-r">Observed</th>
                <th className="bf-r">Expected</th>
              </tr>
            </thead>
            <tbody>
              {ins.rooms.map((r) => (
                <tr key={r.room} data-room={r.room}>
                  <td>{ROOM_LABEL[r.room as PikeRoom]}</td>
                  <td className="bf-r bf-mono">{r.observed}</td>
                  <td className="bf-r bf-mono">{share(r.observed)}</td>
                  <td className="bf-r bf-mono">{share(r.expected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="bf-cap">Nothing logged yet</p>
        )}
        <p className="bf-cap">Expected: the odds tool’s chance behind each door taken, at the party the game most likely left, summed.</p>
      </div>
    </section>
  )
}
