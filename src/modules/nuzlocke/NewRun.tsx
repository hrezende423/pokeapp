import { useState } from 'react'
import { NUZLOCKE_GAMES } from './data'
import { newRun } from './model'
import { nuzlockeDocument } from './nuzlockeStore'
import { PRESETS, PRESET_LABELS, RULE_KEYS, RULE_LABELS, type PresetId, type RuleSet } from './rules'

/** New playthrough: game, name, a preset that only pre-selects toggles, then the toggles. */
export function NewRunForm({ onDone }: { onDone?: () => void }) {
  const [name, setName] = useState('')
  const [game, setGame] = useState<string>(NUZLOCKE_GAMES[0].id)
  const [preset, setPreset] = useState<PresetId>('standard')
  const [rules, setRules] = useState<RuleSet>(PRESETS.standard)
  const pick = (id: PresetId) => {
    setPreset(id)
    setRules(PRESETS[id])
  }
  const start = () => {
    const run = newRun(name || 'Nuzlocke run', game, rules)
    nuzlockeDocument.update((d) => ({ ...d, runs: [...d.runs, run], activeId: run.id }))
    onDone?.()
  }
  return (
    <div data-layout="new-run" data-testid="nuzlocke-new-run">
      <label className="nz-field">
        <span className="cap">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Emerald, first try" aria-label="Run name" />
      </label>
      <div className="nz-sec"><span className="cap">Game</span></div>
      {NUZLOCKE_GAMES.map((g) => (
        <button key={g.id} type="button" className="nz-row" aria-pressed={game === g.id} onClick={() => setGame(g.id)}>
          <span>{g.label}</span>
          <span className="small muted">{game === g.id ? 'Selected' : ''}</span>
        </button>
      ))}
      <p className="nz-note info" data-layout="games-note">More games arrive with their curated area order and unlock map. Only Emerald has one today.</p>
      <div className="nz-sec"><span className="cap">Rules preset</span></div>
      <div className="nz-seg" data-layout="presets" style={{ gridAutoFlow: 'row', gridTemplateColumns: 'repeat(3, 1fr)', rowGap: 'var(--space-2)' }}>
        {(Object.keys(PRESETS) as PresetId[]).map((id) => (
          <button key={id} type="button" className={preset === id ? 'on' : ''} onClick={() => pick(id)}>
            {PRESET_LABELS[id]}
          </button>
        ))}
      </div>
      <div className="nz-sec"><span className="cap">Rules</span></div>
      {RULE_KEYS.map((k) => {
        const locked = k === 'firstEncounterPerArea'
        return (
          <button
            key={k}
            type="button"
            className="nz-row"
            style={{ gridTemplateColumns: 'minmax(0,1fr) 20px' }}
            role="checkbox"
            aria-checked={rules[k]}
            disabled={locked}
            onClick={() => setRules({ ...rules, [k]: !rules[k] })}
          >
            <span className={locked ? 'muted' : ''}>{RULE_LABELS[k]}{k === 'levelCap' ? ' (later)' : ''}</span>
            <span className={`nz-chk${rules[k] ? '' : ' off'}`}>
              <svg className="ic" viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
            </span>
          </button>
        )
      })}
      <div className="nz-pad">
        <button type="button" className="nz-cta" style={{ width: '100%' }} onClick={start} data-testid="nuzlocke-start">
          Start run
        </button>
      </div>
    </div>
  )
}
