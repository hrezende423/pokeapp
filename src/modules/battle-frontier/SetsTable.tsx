import { useMemo, useState } from 'react'
import { getMove, getNature, getSpecies, resolveStatsForGeneration } from '../../data'
import { compareSortValues, type SortValue } from '../../components/sortValues'
import { RangeSlider } from '../../components/ds/EvStatTable'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import { computeStat, type StatKey } from '../team-builder/statMath'
import { FRONTIER_GENERATION, type FrontierSet } from './data'
import { itemName, natureName, speciesName } from './names'
import { Num, SpeciesLink } from './parts'
import { InfoTip } from '../../components/ds/InfoTip'

/**
 * The Sets list view: one row per set, text only, laid out as Bulbapedia's
 * Battle Frontier set tables (owner, 2026-12-18) -- Set, Pokémon, Item, the four
 * moves, Nature -- then the set's final stats, and nothing else: no base stats,
 * no EVs (owner, 2026-12-18). The EVs are already inside the final stats.
 *
 * NO ABILITY COLUMN: a Gen 3 Frontier mon's ability is the personality's low bit
 * (CreateBoxMon), and the personality is rolled at random for the nature, so a
 * set has no fixed ability to print.
 *
 * FINAL STATS USE ONE IV IN EVERY STAT, as a Frontier trainer's do
 * (GetFrontierTrainerFixedIvs): the IV slider picks it, seeded with the
 * trainer's own in a pool, 31 (the best a set can roll) otherwise. The level
 * toggle picks Level 50 or Open Level. Open Level is the player's highest level,
 * never below 60 (GetFrontierEnemyMonLevel), so it has no one value; Level 100,
 * the usual Open team's, stands in for it, and the caption says so. Neither
 * control filters the sets: Open Level only sets stay listed at Level 50.
 */

const MAX_IV = 31
const LEVELS = { lv50: 50, open: 100 } as const
type LevelMode = keyof typeof LEVELS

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
  final: Partial<Record<StatKey, number>>
}

function rowOf(set: FrontierSet, iv: number, level: number): Row {
  const species = set.species_id != null ? getSpecies(set.species_id) : undefined
  const variety = species?.varieties.find((v) => v.is_default) ?? species?.varieties[0]
  const base: Partial<Record<StatKey, number>> = {}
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
        level,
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
    final,
  }
}

interface SortCol {
  key: string
  label: string
  value: (r: Row) => SortValue
  numeric?: boolean
}

const COLS = {
  set: { key: 'set', label: 'Set', value: (r: Row) => r.set.index, numeric: true },
  name: { key: 'name', label: 'Pokémon', value: (r: Row) => r.name },
  item: { key: 'item', label: 'Item', value: (r: Row) => r.item },
  nature: { key: 'nature', label: 'Nature', value: (r: Row) => r.nature },
} satisfies Record<string, SortCol>
const FINAL: SortCol[] = STAT_COLUMNS.map(([k, label]) => ({
  key: `stat-${k}`,
  label,
  value: (r) => r.final[k] ?? null,
  numeric: true,
}))
const ALL: SortCol[] = [...Object.values(COLS), ...FINAL]

export function SetsTable({
  sets,
  initialIv,
  testId,
}: {
  sets: FrontierSet[]
  initialIv: number
  testId: string
}) {
  const [iv, setIv] = useState(initialIv)
  const [levelMode, setLevelMode] = useState<LevelMode>('lv50')
  const level = LEVELS[levelMode]
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'set', dir: 1 })
  const rows = useMemo(() => sets.map((s) => rowOf(s, iv, level)), [sets, iv, level])
  const sorted = useMemo(() => {
    const col = ALL.find((c) => c.key === sort.key) ?? COLS.set
    return rows.slice().sort((a, b) => compareSortValues(col.value(a), col.value(b), sort.dir))
  }, [rows, sort])

  const head = (c: SortCol, colSpan?: number) => {
    const on = sort.key === c.key
    const cls = [c.numeric && 'bf-r', c.key === 'stat-hp' && 'bf-gstart']
      .filter(Boolean)
      .join(' ')
    return (
      <th
        key={c.key}
        colSpan={colSpan}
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

  return (
    <div className="bf-stack" data-layout="sets-table">
      <div className="bf-stat-controls" data-layout="sets-stat-controls">
        <label className="bf-field bf-iv" data-layout="sets-iv" style={{ gridArea: 'iv' }}>
          <span className="bf-cap">IVs, every stat</span>
          <span className="bf-iv-row">
            <RangeSlider max={MAX_IV} value={iv} onChange={setIv} label="IVs" testId={`${testId}-iv`} />
            <span className="bf-mono" data-testid={`${testId}-iv-value`}>
              {iv}
            </span>
          </span>
        </label>
        <span data-layout="sets-level" data-testid={`${testId}-level`} style={{ gridArea: 'level' }}>
          <ToggleSwitch
            id={`${testId}-level`}
            label="Level"
            offLabel="Lv. 50"
            onLabel="Open Lv."
            checked={levelMode === 'open'}
            onChange={(next) => setLevelMode(next ? 'open' : 'lv50')}
          />
        </span>
      </div>
      <p className="bf-cap bf-muted" data-testid={`${testId}-caption`}>
        Stats at Level {level} with {iv} IVs
        <InfoTip label="About these stats">
          <p>
            {iv} IVs in every stat.
            {levelMode === 'open' && ' Open Level matches your highest level, 60 at least.'} Ability is not fixed: it is
            rolled with the personality.
          </p>
        </InfoTip>
      </p>
      <div className="bf-sets-wide">
        <table className="bf-t bf-sets-table" data-testid={testId}>
          <thead>
            <tr>
              {head(COLS.set)}
              {head(COLS.name)}
              {head(COLS.item)}
              <th colSpan={4}>Moves</th>
              {head(COLS.nature)}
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
                  <td
                    key={k}
                    className={k === 'hp' ? 'bf-r bf-gstart' : 'bf-r'}
                    data-stat={k}
                  >
                    {r.final[k] != null ? <Num n={r.final[k]} /> : '—'}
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
