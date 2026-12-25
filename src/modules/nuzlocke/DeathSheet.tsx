import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { AreaDef } from './areas'
import { speciesName } from './helpers'

/** Bottom sheet for a death: where it happened (pre-filled with the catch area) and what killed it. */
export function DeathSheet({
  name,
  speciesId,
  areas,
  defaultArea,
  partner,
  onSave,
  onClose,
}: {
  name: string
  speciesId: number
  areas: readonly AreaDef[]
  defaultArea: string
  partner?: string
  onSave: (area: string, cause: string) => void
  onClose: () => void
}) {
  const [area, setArea] = useState(defaultArea)
  const [cause, setCause] = useState('')
  return createPortal(
    <div className="nz" style={{ display: 'contents' }}><div className="nz-sheet-wrap" data-layout="sheet-wrap" onClick={onClose}>
      <div className="nz-sheet" data-layout="sheet" role="dialog" aria-label={`Mark ${name} dead`} onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <div>
          <div style={{ fontSize: 18, lineHeight: '24px' }}>{name}</div>
          <div className="small muted">{speciesName(speciesId)}</div>
        </div>
        {partner ? <p className="nz-note" data-testid="link-note">Soul Link: your partner loses {partner} too.</p> : null}
        <label className="nz-field" style={{ margin: 0 }}>
          <span className="cap">Died in</span>
          <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area of death">
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="nz-field" style={{ margin: 0 }}>
          <span className="cap">Cause (optional)</span>
          <input value={cause} onChange={(e) => setCause(e.target.value)} placeholder="Crit from Roxanne's Nosepass" aria-label="Cause of death" />
        </label>
        <button type="button" className="nz-cta" data-testid="death-save" onClick={() => onSave(area, cause)}>Mark dead</button>
      </div>
    </div></div>,
    document.body,
  )
}
