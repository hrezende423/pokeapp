import { Frame, Gate, TopBar } from './parts'
import { unlockCounts } from './unlocks'

/** Ticking an unlock opens its methods in every area at once. Counts come from the curated map and the rows. */
export function UnlocksBody({ onBack }: { onBack: () => void }) {
  return (
    <Gate name="unlocks">
      {({ run, data, setUnlock }) => {
        const counts = unlockCounts(data.unlocks, data.rowsByArea)
        const groups = [...new Set(data.unlocks.map((d) => d.group))]
        return (
          <Frame name="unlocks" memory="unlocks">
            <TopBar title="Unlocks" sub={`${run.unlocks.length} of ${data.unlocks.length} owned`} onBack={onBack} />
            <p className="nz-note info">Tick what you own. Its encounters open in every area at once.</p>
            {groups.map((g) => (
              <div key={g} data-layout="unlock-group">
                <div className="nz-sec"><span className="cap">{g}</span></div>
                {data.unlocks.filter((d) => d.group === g).map((d) => {
                  const on = run.unlocks.includes(d.id)
                  const c = counts.get(d.id)
                  return (
                    <button
                      key={d.id}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      className="nz-row"
                      style={{ gridTemplateColumns: 'minmax(0,1fr) 20px' }}
                      onClick={() => setUnlock(d.id, !on)}
                      data-testid={`unlock-${d.id}`}
                    >
                      <span className="l">
                        <div>{d.label}</div>
                        <div className="small muted">
                          Opens {c?.species ?? 0} species in {c?.areas ?? 0} {c?.areas === 1 ? 'area' : 'areas'}
                          {d.requires.length ? ` · needs ${d.requires.join(', ')}` : ''}
                        </div>
                        <div className="small muted">{d.where}{d.verified ? '' : ' · unverified'}</div>
                      </span>
                      <span className={`nz-chk${on ? '' : ' off'}`}>
                        <svg className="ic" viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
          </Frame>
        )
      }}
    </Gate>
  )
}
