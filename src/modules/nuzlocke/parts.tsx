import type { ReactNode } from 'react'
import { ScrollArea } from '../../components/ScrollArea'
import { scrollKey } from '../../components/scrollMemory'
import type { NuzlockeData } from './data'
import type { Run } from './model'
import { Ic, useRunContext } from './helpers'
import './nuzlocke.css'

export function Frame({ name, children, memory }: { name: string; children: ReactNode; memory?: string }) {
  return (
    <div className="nz" data-testid={`nuzlocke-${name}`} data-layout="nuzlocke">
      <ScrollArea className="nz-scroll-area" testId="nuzlocke-scroll-area" memoryKey={memory ? scrollKey('nuzlocke', memory) : undefined}>
        <div className="nz-page" data-layout="nuzlocke-page">
          {children}
        </div>
      </ScrollArea>
    </div>
  )
}

export interface Step { label: string; go: () => void }

export function TopBar({ title, sub, onBack, prev, next }: { title: string; sub?: string; onBack?: () => void; prev?: Step | null; next?: Step | null }) {
  return (
    <header className="nz-top" data-layout="topbar">
      {onBack ? (
        <button type="button" className="back" aria-label="Back" onClick={onBack}>
          <Ic.Back className="ic" />
        </button>
      ) : (
        <span />
      )}
      <h2>{title}</h2>
      {prev !== undefined || next !== undefined ? (
        <span className="steps" data-layout="steps">
          <button type="button" aria-label={prev ? `Previous: ${prev.label}` : 'Previous area'} title={prev?.label} disabled={!prev} onClick={prev?.go} data-testid="area-prev">
            <Ic.Back className="ic" />
          </button>
          <button type="button" aria-label={next ? `Next: ${next.label}` : 'Next area'} title={next?.label} disabled={!next} onClick={next?.go} data-testid="area-next">
            <Ic.Chev className="ic" />
          </button>
        </span>
      ) : (
        <span />
      )}
      {sub ? <span className="sub">{sub}</span> : null}
    </header>
  )
}

export function Tabs<T extends string>({ items, value, onChange }: { items: readonly { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="nz-tabs" role="tablist" data-layout="tabs">
      {items.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={t.id === value} className={t.id === value ? 'sel' : ''} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

/** Shown while the run's game data loads, or when no run exists yet. */
export function Gate({ name, children }: { name: string; children: (c: { run: Run; data: NuzlockeData } & ReturnType<typeof useRunContext>) => ReactNode }) {
  const ctx = useRunContext()
  const { run, state } = ctx
  if (!run) return <Frame name={name}><NoRun /></Frame>
  if (state.status === 'loading') return <Frame name={name}><p className="nz-pad muted">Loading {run.game} data…</p></Frame>
  if (state.status === 'error') return <Frame name={name}><p className="nz-note">Could not load the game data: {state.message}</p></Frame>
  return <>{children({ ...ctx, run, data: state.data })}</>
}

import { NewRunForm } from './NewRun'
function NoRun() {
  return (
    <div data-layout="no-run">
      <TopBar title="Nuzlocke" sub="No run yet" />
      <div className="nz-empty">
        <p className="muted">Start a run to log encounters area by area and see what is still catchable.</p>
      </div>
      <NewRunForm />
    </div>
  )
}
