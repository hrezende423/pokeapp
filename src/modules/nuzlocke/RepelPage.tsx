import { useMemo, useState } from 'react'
import type { EncounterRow } from './areas'
import { isolate, REPEL_METHODS, repelTable } from './repel'
import { Frame, Gate, Tabs, TopBar } from './parts'
import { Ic, methodLabel, speciesName } from './helpers'

type Tab = 'lead' | 'species'

/** Repel planner: pick an area and a method, then either move the lead level or ask which lead isolates a species. */
export function RepelPage() {
  return <Gate name="repel">{({ data }) => <Planner data={data} />}</Gate>
}

function Planner({ data }: { data: Parameters<Parameters<typeof Gate>[0]['children']>[0]['data'] }) {
  const [tab, setTab] = useState<Tab>('lead')
  const options = useMemo(
    () => data.areas.filter((a) => (data.rowsByArea.get(a.id) ?? []).some((r) => REPEL_METHODS.has(r.method))),
    [data],
  )
  const [areaId, setAreaId] = useState(options.find((a) => a.id === 'route-119')?.id ?? options[0]?.id ?? '')
  const rowsOf = (id: string): EncounterRow[] => data.rowsByArea.get(id) ?? []
  const methods = useMemo(() => [...new Set(rowsOf(areaId).map((r) => r.method).filter((m) => REPEL_METHODS.has(m)))], [areaId, data]) // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setMethod] = useState('surf')
  const method = methods.includes(picked) ? picked : (methods[0] ?? '')
  const rows = rowsOf(areaId).filter((r) => r.method === method)
  const [lead, setLead] = useState(31)
  const [target, setTarget] = useState<number | null>(null)
  const table = repelTable(rows, lead)
  const species = table.map((t) => t.speciesId)
  const chosen = target != null && species.includes(target) ? target : (species[species.length - 1] ?? null)
  const through = table.filter((t) => t.through)
  const blocked = table.filter((t) => !t.through)
  const fishing = rowsOf(areaId).some((r) => r.method.endsWith('-rod'))
  const iso = chosen != null ? isolate(rows, chosen) : null
  return (
    <Frame name="repel" memory="repel">
      <TopBar title="Repel planner" sub="Wild Pokémon below the lead level are blocked" />
      <Tabs items={[{ id: 'lead', label: 'By lead level' }, { id: 'species', label: 'By species' }]} value={tab} onChange={setTab} />
      <div data-layout="inputs">
        <label className="nz-field">
          <span className="cap">Area</span>
          <select value={areaId} onChange={(e) => setAreaId(e.target.value)} aria-label="Area" data-testid="repel-area">
            {options.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <div className="nz-seg" data-layout="methods-pick">
          {methods.map((m) => (
            <button key={m} type="button" className={method === m ? 'on' : ''} onClick={() => setMethod(m)}>{methodLabel(m)}</button>
          ))}
        </div>
        {tab === 'lead' ? (
          <div className="nz-pad">
            <div className="cap">Lead level</div>
            <div className="nz-step">
              <button type="button" aria-label="Lower lead level" onClick={() => setLead((l) => Math.max(1, l - 1))}><Ic.Minus className="ic" /></button>
              <span className="v" data-testid="repel-lead">{lead}</span>
              <button type="button" aria-label="Raise lead level" onClick={() => setLead((l) => Math.min(100, l + 1))}><Ic.Plus className="ic" /></button>
            </div>
          </div>
        ) : (
          <label className="nz-field">
            <span className="cap">Target</span>
            <select value={chosen ?? ''} onChange={(e) => setTarget(Number(e.target.value))} aria-label="Target species" data-testid="repel-target">
              {species.map((id) => <option key={id} value={id}>{speciesName(id)}</option>)}
            </select>
          </label>
        )}
      </div>
      {tab === 'lead' ? (
        <div data-layout="result" data-testid="repel-result">
          <div className="nz-sec"><span className="cap">Can appear</span></div>
          {through.map((t) => (
            <div key={t.speciesId} className="nz-row" data-testid="repel-through">
              <span className="l"><div>{speciesName(t.speciesId)}</div><div className="small muted">Lv {t.through![0]}–{t.through![1]} of {t.min}–{t.max}</div></span>
              <span className="small st-caught">Appears</span>
            </div>
          ))}
          {through.length === 0 ? <p className="nz-pad muted small">Nothing gets through: this lead is above every level here.</p> : null}
          <div className="nz-sec"><span className="cap">Blocked</span></div>
          {blocked.map((t) => (
            <div key={t.speciesId} className="nz-row" data-testid="repel-blocked">
              <span className="l"><div>{speciesName(t.speciesId)}</div><div className="small muted">Max Lv {t.max}</div></span>
              <span className="small st-open">Blocked</span>
            </div>
          ))}
          {blocked.length === 0 ? <p className="nz-pad muted small">Nobody is blocked at this lead level.</p> : null}
        </div>
      ) : (
        <div data-layout="result" data-testid="repel-isolate">
          {iso && 'lead' in iso ? (
            <div className="nz-row"><span className="l"><div>Lead level {iso.lead} or higher isolates {speciesName(chosen!)}</div><div className="small muted">Up to {table.find((t) => t.speciesId === chosen)?.max}</div></span><span /></div>
          ) : iso && iso.cannot.length ? (
            <p className="nz-note" data-testid="repel-cannot">
              Cannot isolate {speciesName(chosen!)}: {iso.cannot.map(speciesName).join(', ')} reach{iso.cannot.length === 1 ? 'es' : ''} the same top level.
            </p>
          ) : null}
        </div>
      )}
      <p className="nz-note info">Rule used (Emerald, from pokeemerald): the lead is the first healthy, non-egg Pokémon; a wild level below its level is blocked. {fishing ? 'Rods are not affected by Repel in this game.' : ''}</p>
    </Frame>
  )
}
