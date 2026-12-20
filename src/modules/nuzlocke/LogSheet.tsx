import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { EncounterRow } from './areas'
import { levelRange } from './areas'
import type { Outcome } from './model'
import { Ic, methodLabel, speciesName } from './helpers'

export interface LogDraft {
  outcome: Outcome
  level: number
  nickname: string
  partner: string
}

/** Bottom sheet after tapping a species: everything is pre-filled, so a catch is one more tap. */
export function LogSheet({
  areaName,
  speciesId,
  method,
  rows,
  nicknameRequired,
  soulLink,
  onSave,
  onClose,
}: {
  areaName: string
  speciesId: number
  method: string
  rows: readonly EncounterRow[]
  nicknameRequired: boolean
  soulLink: boolean
  onSave: (d: LogDraft) => void
  onClose: () => void
}) {
  const range = levelRange(rows, speciesId) ?? [1, 100]
  const [outcome, setOutcome] = useState<Outcome>('caught')
  const [level, setLevel] = useState(range[0])
  const [nickname, setNickname] = useState('')
  const [partner, setPartner] = useState('')
  const needsName = outcome === 'caught' && nicknameRequired && nickname.trim() === ''
  const needsPartner = outcome === 'caught' && soulLink && partner.trim() === ''
  // Portal to <body>: inside the scroll area the sheet sits below the shell's fixed nav.
  return createPortal(
    <div className="nz" style={{ display: 'contents' }}><div className="nz-sheet-wrap" data-layout="sheet-wrap" onClick={onClose}>
      <div className="nz-sheet" data-layout="sheet" role="dialog" aria-label={`Log ${speciesName(speciesId)}`} onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <div>
          <div style={{ fontSize: 18, lineHeight: '24px' }}>{speciesName(speciesId)}</div>
          <div className="small muted">
            {areaName} · {methodLabel(method)} · Lv {range[0] === range[1] ? range[0] : `${range[0]}–${range[1]}`}
          </div>
        </div>
        <div className="nz-seg" style={{ padding: 0 }} data-layout="inputs">
          {(['caught', 'fled', 'failed'] as const).map((o) => (
            <button key={o} type="button" className={outcome === o ? 'on' : ''} onClick={() => setOutcome(o)}>
              {o === 'caught' ? 'Caught' : o === 'fled' ? 'Fled' : 'Failed'}
            </button>
          ))}
        </div>
        <div className="nz-step">
          <button type="button" aria-label="Lower level" onClick={() => setLevel((l) => Math.max(1, l - 1))}><Ic.Minus className="ic" /></button>
          <span className="v" data-testid="log-level">{level}</span>
          <button type="button" aria-label="Raise level" onClick={() => setLevel((l) => Math.min(100, l + 1))}><Ic.Plus className="ic" /></button>
        </div>
        {outcome === 'caught' ? (
          <label className="nz-field" style={{ margin: 0 }}>
            <span className="cap">Nickname{nicknameRequired ? '' : ' (optional)'}</span>
            <input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Nickname" aria-label="Nickname" />
          </label>
        ) : null}
        {outcome === 'caught' && soulLink ? (
          <label className="nz-field" style={{ margin: 0 }}>
            <span className="cap">Partner's catch</span>
            <input value={partner} onChange={(e) => setPartner(e.target.value)} placeholder="Species or nickname" aria-label="Partner catch" />
          </label>
        ) : null}
        <button type="button" className="nz-cta" disabled={needsName || needsPartner} data-testid="log-save" onClick={() => onSave({ outcome, level, nickname: nickname.trim(), partner: partner.trim() })}>
          Save
        </button>
      </div>
    </div></div>,
    document.body,
  )
}
