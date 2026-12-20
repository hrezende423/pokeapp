import { useState } from 'react'
import { boardSections } from './areas'
import { NewRunForm } from './NewRun'
import { caughtEvents, deadIds, PARTY_SIZE, slotsOf, withDeath, withRevive, withSlot, type EncounterEvent } from './model'
import { DeathSheet } from './DeathSheet'
import { RulesBody } from './RulesPage'
import { nuzlockeDocument } from './nuzlockeStore'
import { Frame, Gate, Tabs, TopBar } from './parts'
import { Ic, eventId, speciesName, useRunContext } from './helpers'
import { setOpenArea } from './ui'
import { useNav } from '../nav/navContext'
import { UnlocksBody } from './UnlocksPage'

type View = 'home' | 'unlocks' | 'rules' | 'new'
type Tab = 'party' | 'box' | 'graveyard'

/** Run home: counts, what is next, the team, the graveyard. Unlocks and New run are screens inside it. */
export function RunPage() {
  const [view, setView] = useState<View>('home')
  const ctx = useRunContext()
  if (view === 'new' || !ctx.run) {
    return (
      <Frame name="new-run">
        <TopBar title="New run" onBack={ctx.run ? () => setView('home') : undefined} />
        <NewRunForm onDone={() => setView('home')} />
      </Frame>
    )
  }
  if (view === 'unlocks') return <UnlocksBody onBack={() => setView('home')} />
  if (view === 'rules') return <RulesBody onBack={() => setView('home')} />
  return <Gate name="run">{({ run, data, mutate }) => <Home run={run} data={data} mutate={mutate} go={setView} />}</Gate>
}

function Home({
  run,
  data,
  mutate,
  go,
}: {
  run: ReturnType<typeof useRunContext>['run'] & object
  data: Parameters<Parameters<typeof Gate>[0]['children']>[0]['data']
  mutate: ReturnType<typeof useRunContext>['mutate']
  go: (v: View) => void
}) {
  const [tab, setTab] = useState<Tab>('party')
  const [dying, setDying] = useState<EncounterEvent | null>(null)
  const nav = useNav()
  const doc = nuzlockeDocument.useDocument()
  const dead = deadIds(run)
  const caught = caughtEvents(run)
  const alive = caught.filter((e) => !dead.has(e.id))
  const gone = caught.filter((e) => dead.has(e.id))
  const slots = slotsOf(run)
  const party = alive.filter((e) => slots.get(e.id) === 'party')
  const box = alive.filter((e) => slots.get(e.id) === 'box')
  const shown = tab === 'party' ? party : tab === 'box' ? box : gone
  const stamp = () => ({ id: eventId(), at: new Date().toISOString() })
  const sec = boardSections(run, data.areas, data.rowsByArea, data.unlocks)
  const next = sec.open.slice(0, 3).map((id) => data.areas.find((a) => a.id === id)!)
  const nameOf = (id: string) => data.areas.find((a) => a.id === id)?.name ?? id
  const goArea = (id: string) => {
    setOpenArea(id)
    nav.setModule('nuzlocke-areas')
  }
  return (
    <Frame name="run" memory="run">
      <TopBar title={run.name} sub={`${data.game === 'emerald' ? 'Emerald' : data.game} · ${run.status}`} />
      <div className="nz-stats" data-layout="counts" data-testid="run-counts">
        <div><div className="v" data-testid="count-alive">{alive.length}</div><div className="cap">Alive</div></div>
        <div><div className="v" data-testid="count-dead">{gone.length}</div><div className="cap">Dead</div></div>
        <div><div className="v" data-testid="count-done">{sec.done.length}</div><div className="cap">Areas done</div></div>
      </div>
      <button type="button" className="nz-row tap" onClick={() => go('unlocks')} data-testid="open-unlocks">
        <span className="l"><div>Unlocks</div><div className="small muted">{run.unlocks.length} of {data.unlocks.length} owned · {sec.waiting.length} areas waiting</div></span>
        <span />
        <Ic.Chev className="ic" />
      </button>
      <button type="button" className="nz-row tap" onClick={() => go('rules')} data-testid="open-rules">
        <span className="l"><div>Rules</div></span>
        <span />
        <Ic.Chev className="ic" />
      </button>
      <div className="nz-sec"><span className="cap">Next up</span></div>
      {next.map((a) => (
        <button key={a.id} type="button" className="nz-row tap" onClick={() => goArea(a.id)}>
          <span className="l"><div>{a.name}</div></span>
          <span />
          <Ic.Chev className="ic" />
        </button>
      ))}
      {next.length === 0 ? <p className="nz-pad muted small">No area is open right now.</p> : null}
      <Tabs
        items={[
          { id: 'party', label: `Party ${party.length}` },
          { id: 'box', label: `Box ${box.length}` },
          { id: 'graveyard', label: `Graveyard ${gone.length}` },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div data-layout="mons" data-testid={`run-${tab}`}>
        {shown.map((e) => {
          const death = run.events.find((x) => x.type === 'death' && x.ref === e.id)
          return (
            <div key={e.id} className="nz-row" data-testid="mon-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}>
              <span className="l">
                <div>{e.nickname ? `${e.nickname} · ${speciesName(e.speciesId!)}` : speciesName(e.speciesId!)}</div>
                <div className="small muted">
                  {tab === 'graveyard' && death?.type === 'death'
                    ? `Died in ${nameOf(death.area)}${death.cause ? ` · ${death.cause}` : ''}`
                    : `${nameOf(e.area)}${e.level ? ` · Lv ${e.level}` : ''}`}
                </div>
              </span>
              {tab === 'graveyard' ? (
                run.rules.reviveBan ? (
                  <span className="small st-dead">Dead</span>
                ) : (
                  <button type="button" className="small muted" data-testid="revive" onClick={() => mutate((r) => withRevive(r, e.id))}>Revive</button>
                )
              ) : (
                <>
                  <button
                    type="button"
                    className="small muted"
                    data-testid="move-slot"
                    disabled={tab === 'box' && party.length >= PARTY_SIZE}
                    onClick={() => mutate((r) => withSlot(r, e.id, tab === 'party' ? 'box' : 'party', stamp()))}
                  >
                    {tab === 'party' ? 'To box' : 'To party'}
                  </button>
                  <button type="button" className="small muted" data-testid="mark-dead" onClick={() => setDying(e)}>Mark dead</button>
                </>
              )}
            </div>
          )
        })}
        {shown.length === 0 ? <p className="nz-pad muted small">Nothing here yet.</p> : null}
      </div>
      {dying ? (
        <DeathSheet
          name={dying.nickname || speciesName(dying.speciesId!)}
          speciesId={dying.speciesId!}
          areas={data.areas}
          defaultArea={dying.area}
          onClose={() => setDying(null)}
          onSave={(area, cause) => {
            mutate((r) => withDeath(r, dying.id, area, cause, stamp()))
            setDying(null)
          }}
        />
      ) : null}
      <div className="nz-sec"><span className="cap">Runs</span></div>
      {doc.runs.length > 1
        ? doc.runs.map((r) => (
            <button key={r.id} type="button" className="nz-row" aria-pressed={r.id === doc.activeId} onClick={() => nuzlockeDocument.update((d) => ({ ...d, activeId: r.id }))}>
              <span>{r.name}</span>
              <span className="small muted">{r.id === doc.activeId ? 'Active' : 'Switch'}</span>
            </button>
          ))
        : null}
      <button type="button" className="nz-row tap" onClick={() => go('new')} data-testid="new-run">
        <span className="l"><div>New run</div></span>
        <span />
        <Ic.Chev className="ic" />
      </button>
    </Frame>
  )
}
