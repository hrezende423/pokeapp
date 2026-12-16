import { IconSquare, IconSquareCheck } from '@tabler/icons-react'
import { useMemo, useState, type ReactNode } from 'react'
import type { FrontierData, FrontierSet, FrontierTrainer } from './data'
import { TeamCards, type CardMon } from './FrontierCards'
import { itemName, speciesName } from './names'
import { Muted, Num } from './parts'
import { StreakLookup, type StreakLookupInput } from './StreakLookup'

/**
 * Sets & Trainers: the 882 sets, the 300 trainers, and the Streak lookup, as
 * three views of one screen. Switching view or opening a trainer is module-local
 * state, never a back-stack step. Sets are Team Library cards (FrontierCards), a
 * page at a time; the layout is the approved redesign mockup's
 * (frontier-redesign-sets).
 */
type View = 'sets' | 'trainers' | 'lookup'

/** Cards per page of the Sets view, and the first look at a trainer's pool. */
const SET_PAGE = 24
const POOL_FIRST = 12

export function SetsTrainers({ data, lookup }: { data: FrontierData; lookup?: StreakLookupInput }) {
  const [view, setView] = useState<View>(lookup ? 'lookup' : 'sets')
  const tabs: { id: View; label: string; count?: number }[] = [
    { id: 'sets', label: 'Sets', count: data.sets().length },
    { id: 'trainers', label: 'Trainers', count: data.trainers().length },
    { id: 'lookup', label: 'Streak lookup' },
  ]
  const tabRow = (
    <div className="bf-vtabs" role="tablist" data-layout="sets-views" style={{ gridArea: 'views' }}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={view === t.id}
          data-testid={`frontier-view-${t.id}`}
          onClick={() => setView(t.id)}
        >
          {t.label}
          {t.count != null && (
            <>
              {' '}
              <span className="bf-mono bf-muted">{t.count}</span>
            </>
          )}
        </button>
      ))}
    </div>
  )
  /* Each view is one flat stack with the view row on top, as the mockup's sets-body. */
  if (view === 'sets') return <SetsView data={data} tabs={tabRow} />
  if (view === 'trainers') return <TrainersView data={data} tabs={tabRow} />
  return (
    <div className="bf-stack bf-lookup-body" data-layout="lookup-body">
      {tabRow}
      <div style={{ gridArea: 'lookup' }}>
        <StreakLookup data={data} initial={lookup} />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ sets */

/** A set as a card; its index and Level 50 rule go to the detail strip. */
const setCard = (s: FrontierSet): CardMon => ({
  ...s,
  key: String(s.index),
  extra: [['Set', s.openOnly ? `#${s.index} · Open Level only` : `#${s.index}`]],
})

function SetsView({ data, tabs }: { data: FrontierData; tabs: ReactNode }) {
  const [query, setQuery] = useState('')
  const [openOnly, setOpenOnly] = useState(false)
  const [pages, setPages] = useState(1)
  /** What a set is searchable by: its species, the classes that draw it, its held item. */
  const haystack = useMemo(() => {
    const classes = new Map<number, Set<string>>()
    for (const t of data.trainers())
      for (const i of t.setIndices) {
        const set = classes.get(i) ?? new Set<string>()
        if (t.className) set.add(t.className)
        classes.set(i, set)
      }
    return data
      .sets()
      .map((s) =>
        [s.species_id != null ? speciesName(s.species_id) : '', itemName(s.item_id), ...(classes.get(s.index) ?? [])]
          .join('\n')
          .toLowerCase(),
      )
  }, [data])
  const q = query.trim().toLowerCase()
  const shown = data.sets().filter((s) => (!openOnly || s.openOnly) && (!q || haystack[s.index].includes(q)))
  const page = shown.slice(0, pages * SET_PAGE)

  return (
    <div className="bf-stack bf-sets-view" data-layout="sets-body">
      {tabs}
      <div className="bf-three" data-layout="sets-controls" style={{ gridArea: 'controls' }}>
        <label className="bf-field" style={{ gridArea: 'a' }}>
          <span className="bf-cap">Search species, class or held item</span>
          <input
            className="bf-uf"
            placeholder="Search"
            data-testid="sets-search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPages(1)
            }}
          />
        </label>
        <span style={{ gridArea: 'b', alignSelf: 'end' }}>
          <button
            className="bf-textfilter"
            type="button"
            aria-pressed={openOnly}
            data-testid="sets-open-only"
            onClick={() => {
              setOpenOnly((v) => !v)
              setPages(1)
            }}
          >
            {openOnly ? (
              <IconSquareCheck size={20} stroke={1.5} aria-hidden />
            ) : (
              <IconSquare size={20} stroke={1.5} aria-hidden />
            )}
            Open Level only
          </button>
        </span>
      </div>
      <p className="bf-cap" data-layout="sets-count" data-testid="sets-count" style={{ gridArea: 'count' }}>
        {shown.length} sets
      </p>
      <div data-layout="sets-list" data-testid="sets-list" style={{ gridArea: 'list' }}>
        {page.length > 0 && (
          <TeamCards key={`${q}|${openOnly}`} team={page.map(setCard)} generation={3} testId="sets-cards" />
        )}
        {shown.length > page.length && (
          <p className="bf-more">
            <Muted>
              Showing <Num n={page.length} /> of <Num n={shown.length} /> ·{' '}
            </Muted>
            <button type="button" className="bf-link bf-strong" data-testid="sets-more" onClick={() => setPages((n) => n + 1)}>
              Show more
            </button>
          </p>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ trainers */

/**
 * A trainer id's IVs (GetFrontierTrainerFixedIvs), read off the loader's own
 * pools: every normal and Hard row's trainer-id slices together cover ids 0-299.
 */
function trainerIvs(data: FrontierData): Map<number, number> {
  const out = new Map<number, number>()
  for (let c = 0; c < 8; c++)
    for (const battle of [0, 6]) {
      const pool = data.trainerPoolForStreak({ facility: 'tower', levelMode: 'lv50', streak: c * 7 + battle })
      for (const s of pool.ivBand.byTrainerId ?? []) for (let id = s.from; id <= s.to; id++) out.set(id, s.iv)
    }
  return out
}

function TrainersView({ data, tabs }: { data: FrontierData; tabs: ReactNode }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const ivs = useMemo(() => trainerIvs(data), [data])
  const q = query.trim().toLowerCase()
  const shown = data
    .trainers()
    .filter((t) => !q || `${t.className ?? ''}\n${t.name ?? ''}`.toLowerCase().includes(q))
  const current = shown.find((t) => t.id === open) ?? shown[0]

  return (
    <div className="bf-stack bf-trainers-view" data-layout="trainers-body">
      {tabs}
      <div className="bf-trainers" data-layout="trainers" style={{ gridArea: 'list' }}>
        <div className="bf-stack" style={{ gridArea: 'side' }}>
          <label className="bf-field" data-layout="trainers-search">
            <span className="bf-cap">Search class or name</span>
            <input
              className="bf-uf"
              placeholder="Search"
              data-testid="trainers-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <nav className="bf-rail bf-trainer-list" data-layout="trainer-list" data-testid="trainers-list" aria-label="Trainers">
            {shown.map((t) => (
              <button
                key={t.id}
                type="button"
                className="bf-rail-item"
                aria-current={t === current ? 'true' : undefined}
                data-trainer-id={t.id}
                data-testid={`trainer-open-${t.id}`}
                onClick={() => setOpen(t.id)}
              >
                <span>{t.name}</span> <span className="bf-muted">{t.className}</span>
              </button>
            ))}
          </nav>
        </div>
        <div style={{ gridArea: 'main' }}>
          {current ? (
            <TrainerPool key={current.id} t={current} data={data} iv={ivs.get(current.id)} />
          ) : (
            <p className="bf-notice">No trainer matches “{query}”.</p>
          )}
        </div>
      </div>
    </div>
  )
}

function TrainerPool({ t, data, iv }: { t: FrontierTrainer; data: FrontierData; iv: number | undefined }) {
  const [all, setAll] = useState(false)
  const sets = t.setIndices.map((i) => data.sets()[i])
  const shown = all ? sets : sets.slice(0, POOL_FIRST)
  return (
    <section className="bf-stack bf-trainer-pool" data-layout="trainer-body" data-testid={`trainer-sets-${t.id}`} aria-label={t.name ?? ''}>
      <header className="bf-brain-head" data-layout="trainer-head">
        <h2 className="bf-name bf-article-title">{t.name}</h2>
        <span className="bf-meta bf-muted">
          {t.className} · ID <Num n={t.id} />
          {iv != null && (
            <>
              {' '}
              · IVs <Num n={iv} />
            </>
          )}
        </span>
      </header>
      <p className="bf-muted">
        Draws from {sets.length} sets ({sets.filter((s) => s.openOnly).length} Open Level only).
        {!all && sets.length > POOL_FIRST && ` First ${POOL_FIRST}:`}
      </p>
      <TeamCards key={String(all)} team={shown.map(setCard)} generation={3} testId="trainer-cards" />
      {!all && sets.length > POOL_FIRST && (
        <p>
          <button type="button" className="bf-link bf-strong" data-testid="trainer-show-all" onClick={() => setAll(true)}>
            Show all {sets.length}
          </button>
        </p>
      )}
    </section>
  )
}
