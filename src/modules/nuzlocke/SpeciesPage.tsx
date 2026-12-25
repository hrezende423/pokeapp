import { useMemo, useState } from 'react'
import { speciesStatus, type SpeciesStatus } from './coverage'
import { Frame, Gate, Tabs, TopBar } from './parts'
import { Ic, methodLabel, speciesName } from './helpers'
import { setOpenArea } from './ui'
import { useNav } from '../nav/navContext'

type Tab = 'available' | 'caught' | 'dead' | 'blocked'

/** Species coverage: where each species of the run's game stands. Available is the work list. */
export function SpeciesPage() {
  return <Gate name="species">{({ run, data }) => <Species run={run} data={data} />}</Gate>
}

function Species({ run, data }: Pick<Parameters<Parameters<typeof Gate>[0]['children']>[0], 'run' | 'data'>) {
  const [tab, setTab] = useState<Tab>('available')
  const nav = useNav()
  const rows = useMemo(() => {
    const ids = [...new Set(data.rows.map((r) => r.species_id))]
    for (const e of run.events) if (e.type === 'encounter' && e.speciesId != null) ids.push(e.speciesId)
    return [...new Set(ids)]
      .map((id) => ({ id, name: speciesName(id), status: speciesStatus(run, id, data.areas, data.rowsByArea, data.unlocks, data.lineOf) as SpeciesStatus }))
      .sort((a, b) => a.id - b.id)
  }, [run, data])
  const count = (k: Tab) => rows.filter((r) => group(r.status) === k).length
  const shown = rows.filter((r) => group(r.status) === tab)
  const areaName = (id: string) => data.areas.find((a) => a.id === id)?.name ?? id
  const open = (id: string) => {
    setOpenArea(id)
    nav.setModule('nuzlocke-areas')
  }
  return (
    <Frame name="species" memory="species">
      <TopBar title="Species" sub={`${run.name} · ${rows.length} species`} />
      <Tabs
        items={[
          { id: 'available', label: `Available ${count('available')}` },
          { id: 'caught', label: `Caught ${count('caught')}` },
          { id: 'dead', label: `Dead ${count('dead')}` },
          { id: 'blocked', label: `Blocked ${count('blocked')}` },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div data-layout="species-list" data-testid={`species-${tab}`}>
        {shown.map((r) => (
          <SpeciesRow key={r.id} id={r.id} name={r.name} status={r.status} areaName={areaName} data={data} onOpen={open} />
        ))}
        {shown.length === 0 ? <p className="nz-pad muted small">Nothing here yet.</p> : null}
      </div>
    </Frame>
  )
}

function group(s: SpeciesStatus): Tab | 'other' {
  if (s.kind === 'caught') return 'caught'
  if (s.kind === 'dead') return 'dead'
  if (s.kind === 'blocked') return 'blocked'
  return 'available'
}

function SpeciesRow({
  id,
  name,
  status,
  areaName,
  data,
  onOpen,
}: {
  id: number
  name: string
  status: SpeciesStatus
  areaName: (id: string) => string
  data: Parameters<Parameters<typeof Gate>[0]['children']>[0]['data']
  onOpen: (areaId: string) => void
}) {
  let line: string
  let first: string | null = null
  if (status.kind === 'available') {
    const w = status.where
    first = w[0].area
    line = `${areaName(w[0].area)} · ${methodLabel(w[0].method)}${w.length > 1 ? ` · +${w.length - 1} more` : ''}`
  } else if (status.kind === 'locked') {
    line = `Needs ${data.unlocks.find((d) => d.id === status.unlock)?.label ?? status.unlock}`
  } else if (status.kind === 'caught' || status.kind === 'dead') {
    line = areaName(status.area)
    first = status.area
  } else if (status.kind === 'blocked') {
    line = `Dupes clause: ${speciesName(status.by)} line`
  } else {
    line = 'No open encounter left'
  }
  const cls = status.kind === 'dead' ? 'st-dead' : status.kind === 'blocked' ? 'st-block' : status.kind === 'locked' || status.kind === 'unavailable' ? 'muted' : ''
  return (
    <button type="button" className="nz-row tap" disabled={!first} onClick={() => first && onOpen(first)} data-testid="species-line" data-species={id}>
      <span className="l">
        <div>{name}</div>
        <div className={`small ${cls}`}>{line}</div>
      </span>
      <span className="mono muted small">#{id}</span>
      {first ? <Ic.Chev className="ic" /> : <span />}
    </button>
  )
}
