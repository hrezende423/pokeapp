import { useMemo, useState, type ReactNode } from 'react'
import { getMove, getNature, getSpecies, resolveStatsForGeneration } from '../../data'
import { compareSortValues, type SortValue } from '../../components/sortValues'
import { computeStat, type StatKey } from '../team-builder/statMath'
import { FRONTIER_GENERATION, type FrontierSet } from './data'
import { itemName, natureName, speciesName } from './names'
import { Num, SpeciesLink } from './parts'

/**
 * The Sets list view: one row per set, text only, laid out as Bulbapedia's
 * Battle Frontier set tables (owner, 2026-12-18) -- Set, Pokémon, Item, the four
 * moves, Nature, EVs -- plus the species' base stats and the set's final stats.
 *
 * NO ABILITY COLUMN: a Gen 3 Frontier mon's ability is the personality's low bit
 * (CreateBoxMon), and the personality is rolled at random for the nature, so a
 * set has no fixed ability to print.
 *
 * FINAL STATS ARE AT LEVEL 50 with one IV in every stat: the trainer's own when
 * the table is a trainer's pool, 31 (the best a set can roll) otherwise. Open
 * Level scales to the player's highest level (60 and up), so it has no one
 * level to print; Level 50 is the reference point, and the caption says so.
 */

const LEVEL = 50

const STAT_COLUMNS: readonly [StatKey, string][] = [
  ['hp', 'HP'],
  ['attack', 'Atk'],
  ['defense', 'Def'],
  ['special-attack', 'SpA'],
  ['special-defense', 'SpD'],
  ['speed', 'Spe'],
]

interface Row {
  set: FrontierSet
  name: string
  item: string
  nature: string
  base: Partial<Record<StatKey, number>>
  final: Partial<Record<StatKey, number>>
}

function rowOf(set: FrontierSet, iv: number): Row {
  const species = set.species_id != null ? getSpecies(set.species_id) : undefined
  const variety = species?.varieties.find((v) => v.is_default) ?? species?.varieties[0]
  const base: Row['base'] = {}
  for (const s of variety ? resolveStatsForGeneration(variety, FRONTIER_GENERATION) : [])
    base[s.stat as StatKey] = s.base_stat
  const nature = set.nature_id != null ? getNature(set.nature_id) : undefined
  const mods = {
    increased: (nature?.increased_stat ?? null) as StatKey | null,
    decreased: (nature?.decreased_stat ?? null) as StatKey | null,
  }
  const effort = Object.fromEntries(
    STAT_COLUMNS.map(([k]) => [k, set.evs?.[k as keyof typeof set.evs] ?? 0]),
  )
  const individual = Object.fromEntries(STAT_COLUMNS.map(([k]) => [k, iv]))
  const final: Row['final'] = {}
  for (const [k] of STAT_COLUMNS)
    if (base[k] != null)
      final[k] = computeStat({
        generation: FRONTIER_GENERATION,
        level: LEVEL,
        base: base[k],
        key: k,
        effort,
        individual,
        nature: mods,
      })
  return {
    set,
    name: set.species_id != null ? speciesName(set.species_id) : '',
    item: itemName(set.item_id),
    nature: natureName(set.nature_id),
    base,
    final,
  }
}

interface SortCol {
  key: string
  label: string
  value: (r: Row) => SortValue
  numeric?: boolean
}

const evOf = (r: Row, k: StatKey): number | null =>
  r.set.evs?.[k as keyof NonNullable<FrontierSet['evs']>] || null

const statCols = (
  prefix: string,
  get: (r: Row, k: StatKey) => number | null | undefined,
): SortCol[] =>
  STAT_COLUMNS.map(([k, label]) => ({
    key: `${prefix}-${k}`,
    label,
    value: (r) => get(r, k) ?? null,
    numeric: true,
  }))

const COLS = {
  set: { key: 'set', label: 'Set', value: (r: Row) => r.set.index, numeric: true },
  name: { key: 'name', label: 'Pokémon', value: (r: Row) => r.name },
  item: { key: 'item', label: 'Item', value: (r: Row) => r.item },
  nature: { key: 'nature', label: 'Nature', value: (r: Row) => r.nature },
} satisfies Record<string, SortCol>
const BASE = statCols('base', (r, k) => r.base[k])
const EVS = statCols('ev', evOf)
const FINAL = statCols('stat', (r, k) => r.final[k])
const ALL: SortCol[] = [...Object.values(COLS), ...BASE, ...EVS, ...FINAL]

export function SetsTable({
  sets,
  iv,
  testId,
}: {
  sets: FrontierSet[]
  iv: number
  testId: string
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'set', dir: 1 })
  const rows = useMemo(() => sets.map((s) => rowOf(s, iv)), [sets, iv])
  const sorted = useMemo(() => {
    const col = ALL.find((c) => c.key === sort.key) ?? COLS.set
    return rows.slice().sort((a, b) => compareSortValues(col.value(a), col.value(b), sort.dir))
  }, [rows, sort])

  const head = (c: SortCol, span?: { rowSpan?: number }) => {
    const on = sort.key === c.key
    const cls = [c.numeric && 'bf-r', c.key.endsWith('-hp') && 'bf-gstart']
      .filter(Boolean)
      .join(' ')
    return (
      <th
        key={c.key}
        rowSpan={span?.rowSpan}
        className={cls || undefined}
        aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
      >
        <button
          type="button"
          className="bf-sort"
          data-testid={`${testId}-sort-${c.key}`}
          onClick={() => setSort({ key: c.key, dir: on && sort.dir === 1 ? -1 : 1 })}
        >
          {c.label}
          <span className="bf-sort-arrow" aria-hidden>
            {on ? (sort.dir === 1 ? '▲' : '▼') : ''}
          </span>
        </button>
      </th>
    )
  }
  const num = (n: number | null | undefined): ReactNode => (n ? <Num n={n} /> : '—')

  return (
    <div className="bf-stack" data-layout="sets-table">
      <p className="bf-cap bf-muted" data-testid={`${testId}-caption`}>
        Stats at Level {LEVEL} with {iv} IVs in every stat. Ability is not fixed: it is rolled with
        the personality.
      </p>
      <div className="bf-tw">
        <table className="bf-t bf-sets-table" data-testid={testId}>
          <thead>
            <tr>
              {head(COLS.set, { rowSpan: 2 })}
              {head(COLS.name, { rowSpan: 2 })}
              {head(COLS.item, { rowSpan: 2 })}
              <th colSpan={4} rowSpan={2}>
                Moves
              </th>
              {head(COLS.nature, { rowSpan: 2 })}
              <th colSpan={6} className="bf-group bf-gstart">
                Base stats
              </th>
              <th colSpan={6} className="bf-group bf-gstart">
                EVs
              </th>
              <th colSpan={6} className="bf-group bf-gstart">
                Stats · Lv. {LEVEL}
              </th>
            </tr>
            <tr>
              {BASE.map((c) => head(c))}
              {EVS.map((c) => head(c))}
              {FINAL.map((c) => head(c))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.set.index} data-set-index={r.set.index}>
                <td className="bf-r bf-nw">
                  <Num n={r.set.index} />
                  {r.set.openOnly && (
                    <span className="bf-muted" title="Open Level only">
                      {' '}
                      Open
                    </span>
                  )}
                </td>
                <td className="bf-nw">
                  <SpeciesLink id={r.set.species_id} generation={FRONTIER_GENERATION} />
                </td>
                <td className="bf-nw">{r.item}</td>
                {[0, 1, 2, 3].map((i) => (
                  <td key={i} className="bf-nw">
                    {r.set.moves[i] != null
                      ? (getMove(r.set.moves[i])?.display_name ?? `move ${r.set.moves[i]}`)
                      : '—'}
                  </td>
                ))}
                <td>{r.nature}</td>
                {STAT_COLUMNS.map(([k]) => (
                  <td key={`b${k}`} className={k === 'hp' ? 'bf-r bf-gstart' : 'bf-r'}>
                    {num(r.base[k])}
                  </td>
                ))}
                {STAT_COLUMNS.map(([k]) => (
                  <td key={`e${k}`} className={k === 'hp' ? 'bf-r bf-gstart' : 'bf-r'}>
                    {num(evOf(r, k))}
                  </td>
                ))}
                {STAT_COLUMNS.map(([k]) => (
                  <td
                    key={`s${k}`}
                    className={k === 'hp' ? 'bf-r bf-gstart' : 'bf-r'}
                    data-stat={k}
                  >
                    {num(r.final[k])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
