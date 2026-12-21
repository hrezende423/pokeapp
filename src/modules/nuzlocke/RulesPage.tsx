import { Frame, TopBar } from './parts'
import { useRunContext } from './helpers'
import { RULE_KEYS, RULE_LABELS } from './rules'

/** The run's rule toggles. The log is append-only and every screen reads the rules live, so a change applies to all past events. */
export function RulesBody({ onBack }: { onBack: () => void }) {
  const { run, mutate } = useRunContext()
  if (!run) return null
  return (
    <Frame name="rules">
      <TopBar title="Rules" sub="Applies to the whole log" onBack={onBack} />
      {RULE_KEYS.map((k) => {
        const locked = k === 'firstEncounterPerArea'
        return (
          <button
            key={k}
            type="button"
            className="nz-row"
            style={{ gridTemplateColumns: 'minmax(0,1fr) 20px' }}
            role="checkbox"
            aria-checked={run.rules[k]}
            disabled={locked}
            data-testid={`rule-${k}`}
            onClick={() => mutate((r) => ({ ...r, rules: { ...r.rules, [k]: !r.rules[k] } }))}
          >
            <span className={locked ? 'muted' : ''}>{RULE_LABELS[k]}</span>
            <span className={`nz-chk${run.rules[k] ? '' : ' off'}`}>
              <svg className="ic" viewBox="0 0 24 24"><path d="M5 12l5 5L20 7" /></svg>
            </span>
          </button>
        )
      })}
    </Frame>
  )
}
