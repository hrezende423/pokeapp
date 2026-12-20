import { useEffect, useMemo, useState } from 'react'
import { areaMethods, areaState, boardSections, chanceOf, levelRange, PERCENT_METHODS, type AreaDef, type MethodView } from './areas'
import { dupeBlock } from './dupes'
import { useNav } from '../nav/navContext'
import { LogSheet, type LogDraft } from './LogSheet'
import { caughtEvents, type Run } from './model'
import { Frame, Gate, TopBar } from './parts'
import { Ic, eventId, methodLabel, speciesName, useRunContext } from './helpers'
import { setOpenArea, useOpenArea } from './ui'
import { AreaMap, type MapState } from './AreaMap'
import { sourceKindOf, type UnlockDef } from './unlocks'
import type { NuzlockeData } from './data'

function stateText(run: Run, areaId: string): string {
  const first = run.events.find((e) => e.type === 'encounter' && e.area === areaId && (!run.rules.exemptGiftsTradesStarter || e.source == null || e.source === 'wild'))
  if (!first || first.type !== 'encounter') return 'Open'
  if (first.outcome === 'caught') return `Caught ${first.speciesId ? speciesName(first.speciesId) : ''}`.trim()
  return first.outcome === 'fled' ? 'Fled' : first.outcome === 'failed' ? 'Failed' : 'Skipped'
}

function remaining(views: MethodView[], defs: readonly UnlockDef[]): string {
  const wild = views.filter((v) => v.wild)
  const open = wild.filter((v) => !v.locked && !v.used).map((v) => methodLabel(v.method))
  const locked = wild.filter((v) => v.locked && !v.used).map((v) => methodLabel(v.method))
  const bits = [...open]
  if (locked.length) bits.push(`${locked.join(', ')} locked`)
  if (!bits.length) bits.push(wild.length ? 'nothing left' : 'no wild encounters')
  void defs
  return bits.join(' · ')
}

export function AreasPage() {
  return <Gate name="areas">{(c) => <Areas {...c} />}</Gate>
}

type RunCtx = ReturnType<typeof useRunContext>
type Ctx = { run: Run; data: NuzlockeData; addEvent: RunCtx['addEvent']; mutate: RunCtx['mutate'] }

function Areas({ run, data, addEvent, mutate }: Ctx) {
  const open = useOpenArea()
  const nav = useNav()
  useEffect(() => setOpenArea(null), [nav.moduleNonce])
  const area = open ? data.areas.find((a) => a.id === open) : undefined
  return area ? <Detail area={area} run={run} data={data} addEvent={addEvent} mutate={mutate} /> : <AreasBoard run={run} data={data} />
}

function AreasBoard({ run, data }: { run: Run; data: NuzlockeData }) {
  const [q, setQ] = useState('')
  const sections = useMemo(() => boardSections(run, data.areas, data.rowsByArea, data.unlocks), [run, data])
  const states = useMemo(() => {
    const m = new Map<string, MapState>()
    for (const k of ['open', 'waiting', 'done', 'noWild'] as const) for (const id of sections[k]) m.set(id, k)
    return m
  }, [sections])
  const ids = data.areas.filter((a) => (q.trim() ? a.name.toLowerCase().includes(q.trim().toLowerCase()) : true)).map((a) => a.id)
  const byId = useMemo(() => new Map(data.areas.map((a) => [a.id, a])), [data])
  return (
    <Frame name="areas" memory="areas">
      <TopBar title="Areas" sub={`${run.name} · ${sections.done.length} of ${data.areas.length} done`} />
      <AreaMap areas={data.areas} states={states} onPick={setOpenArea} />
      <label className="nz-field" data-layout="search">
        <span className="cap">Search</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Route, city or cave" aria-label="Search areas" />
      </label>
      <div data-layout="areas-list" data-testid="areas-all">
        <div className="nz-sec">
          <span className="cap">In game order</span>
          <span className="cap" data-testid="areas-count">{ids.length}</span>
        </div>
        {ids.map((id) => {
          const a = byId.get(id)!
          const views = areaMethods(run, a.id, data.rowsByArea.get(a.id) ?? [], data.unlocks)
          const st = areaState(run, a.id)
          const kind = states.get(id) ?? 'noWild'
          return (
            <button key={id} type="button" className={`nz-row tap ${kind}`} onClick={() => setOpenArea(id)} data-testid="area-row" data-area={id} data-state={kind}>
              <span className="l">
                <div>{a.name}</div>
                <div className="small muted">{kind === 'done' ? stateText(run, id) : remaining(views, data.unlocks)}</div>
              </span>
              <span className={`small ${st === 'failed' ? 'st-dead' : 'st-open'}`}>{kind === 'open' || kind === 'waiting' || kind === 'noWild' ? '' : stateText(run, id)}</span>
              <Ic.Chev className="ic" />
            </button>
          )
        })}
        {ids.length === 0 ? <p className="nz-pad muted small">Nothing matches.</p> : null}
      </div>
    </Frame>
  )
}

interface Pick {
  speciesId: number
  method: string
  /** The floor/room the Pokémon was picked from (a location area), when the area has several. */
  sub?: number
}

function Detail({
  area,
  run,
  data,
  addEvent,
  mutate,
}: {
  area: AreaDef
  run: Run
  data: NuzlockeData
  addEvent: ReturnType<typeof useRunContext>['addEvent']
  mutate: ReturnType<typeof useRunContext>['mutate']
}) {
  const [pick, setPick] = useState<Pick | null>(null)
  const rows = data.rowsByArea.get(area.id) ?? []
  const views = areaMethods(run, area.id, rows, data.unlocks)
  const floors = data.floorsByArea.get(area.id) ?? 1
  const at = data.areas.findIndex((a) => a.id === area.id)
  const stepTo = (d: number) => {
    const t = data.areas[at + d]
    return t ? { label: t.name, go: () => setOpenArea(t.id) } : null
  }
  const st = areaState(run, area.id)
  const last = [...run.events].reverse().find((e) => e.type === 'encounter' && e.area === area.id)
  const log = (outcome: 'failed' | 'fled' | 'skipped') =>
    addEvent({ id: eventId(), at: new Date().toISOString(), type: 'encounter', area: area.id, outcome })
  const save = (d: LogDraft) => {
    if (!pick) return
    addEvent({
      id: eventId(),
      at: new Date().toISOString(),
      type: 'encounter',
      area: area.id,
      outcome: d.outcome,
      speciesId: pick.speciesId,
      level: d.level,
      method: pick.method,
      nickname: d.nickname || undefined,
      partner: run.rules.soulLink && d.partner ? d.partner : undefined,
      source: sourceKindOf(pick.method),
    })
    setPick(null)
  }
  const subtitle = st === 'open' ? 'First encounter open' : stateText(run, area.id)
  return (
    <Frame name="area" memory={`area-${area.id}`}>
      <TopBar title={area.name} sub={subtitle} onBack={() => setOpenArea(null)} prev={stepTo(-1)} next={stepTo(1)} />
      {!area.verified ? <p className="nz-note info">Position in the order is unverified: {area.source}</p> : null}
      {views.some((v) => v.wild) ? (
        <>
          <div className="nz-seg" data-layout="inputs" style={{ gridAutoColumns: '1fr' }}>
            <button type="button" onClick={() => log('failed')}>Failed</button>
            <button type="button" onClick={() => log('fled')}>Fled</button>
            <button type="button" onClick={() => log('skipped')}>Skip</button>
          </div>
          <p className="small muted" style={{ padding: '0 var(--space-4) var(--space-3)' }}>Tap a Pokémon below to log it as the catch.</p>
        </>
      ) : null}
      {views.length === 0 ? <p className="nz-pad muted">No encounters recorded for this area.</p> : null}
      <div data-layout="methods">
        {views.map((v) => {
          const speciesCount = new Set(v.rows.map((r) => r.species_id)).size
          const closed = v.wild && v.used
          return (
            <div key={v.method} data-testid={`method-${v.method}`} data-locked={v.locked ?? undefined}>
              <div className="nz-grp">
                <span className="cap" style={{ color: 'var(--color-text-default)' }}>{methodLabel(v.method)}</span>
                {v.locked ? (
                  <span className="lock small"><Ic.Lock className="ic" />Needs {data.unlocks.find((d) => d.id === v.locked)?.label ?? v.locked}</span>
                ) : closed ? (
                  <span className="small muted">First encounter used</span>
                ) : (
                  <span className="mono muted small">{speciesCount} species</span>
                )}
              </div>
              {v.subs.map((sub) => {
                const ids = [...new Set(sub.rows.map((r) => r.species_id))].sort((x, y) => chanceOf(sub.rows, y) - chanceOf(sub.rows, x))
                return (
                  <div key={sub.id} data-testid="sub-area" data-sub={sub.id}>
                    {floors > 1 ? <div className="nz-sub small muted">{data.subLabel(sub.id)}</div> : null}
                    {ids.map((id) => {
                      const block = v.wild ? dupeBlock(run, id, data.lineOf) : null
                      const own = caughtEvents(run).some((e) => e.speciesId === id)
                      const off = !!v.locked || closed || !!block
                      const range = levelRange(sub.rows, id)!
                      const body = (
                        <>
                          <span className="l">
                            <div>{speciesName(id)}</div>
                            {block ? <div className="small st-block">Dupes clause: {speciesName(block.speciesId!)} line already caught</div> : null}
                            {own && !block ? <div className="small muted">Caught</div> : null}
                          </span>
                          <span className="mono muted small">{range[0] === range[1] ? range[0] : `${range[0]}–${range[1]}`}</span>
                          <span className="mono small r">{PERCENT_METHODS.has(v.method) ? `${chanceOf(sub.rows, id)}%` : ''}</span>
                        </>
                      )
                      const style = { gridTemplateColumns: 'minmax(0,1fr) 64px 48px' }
                      return off ? (
                        <div key={id} className="nz-row lockrow" style={style} data-testid="species-row" data-species={id}>{body}</div>
                      ) : (
                        <button key={id} type="button" className="nz-row" style={style} onClick={() => setPick({ speciesId: id, method: v.method, sub: floors > 1 ? sub.id : undefined })} data-testid="species-row" data-species={id}>
                          {body}
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      {last ? (
        <button
          type="button"
          className="nz-row tap"
          onClick={() => mutate((r) => ({ ...r, events: r.events.filter((e) => e.id !== last.id) }))}
          data-testid="undo-last"
        >
          <span className="l"><div>Undo last entry</div><div className="small muted">Removes the newest log line for this area</div></span>
          <span />
          <span />
        </button>
      ) : null}
      {pick ? (
        <LogSheet
          areaName={area.name}
          speciesId={pick.speciesId}
          method={pick.method}
          rows={(() => {
            const v = views.find((x) => x.method === pick.method)
            return (pick.sub != null ? v?.subs.find((x) => x.id === pick.sub)?.rows : v?.rows) ?? []
          })()}
          nicknameRequired={run.rules.nicknameRequired}
          soulLink={run.rules.soulLink}
          onSave={save}
          onClose={() => setPick(null)}
        />
      ) : null}
    </Frame>
  )
}
