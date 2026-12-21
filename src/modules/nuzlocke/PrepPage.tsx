import type { Boss } from './bosses'
import { bossesBeaten, caughtEvents, deadIds, type Run } from './model'
import { Frame, TopBar } from './parts'
import { speciesName, useBosses } from './helpers'

/** Pre-battle prep: the next boss's team, the level cap, and who of yours is still alive. */
export function PrepBody({ run, bosses, onBack }: { run: Run; bosses: Boss[]; onBack: () => void }) {
  const beaten = bossesBeaten(run)
  const boss = bosses[beaten]
  const dead = deadIds(run)
  const alive = caughtEvents(run).filter((e) => !dead.has(e.id))
  return (
    <Frame name="prep">
      <TopBar title={boss ? boss.name : 'Champion beaten'} sub={boss ? `Boss ${beaten + 1} of ${bosses.length}` : undefined} onBack={onBack} />
      {boss ? (
        <>
          <div className="nz-stats" data-layout="counts">
            <div><div className="v" data-testid="prep-cap">{boss.cap}</div><div className="cap">Top level</div></div>
            <div><div className="v">{boss.party.length}</div><div className="cap">Pokémon</div></div>
            <div><div className="v">{alive.length}</div><div className="cap">Yours alive</div></div>
          </div>
          <div className="nz-sec"><span className="cap">Their team</span></div>
          {boss.party.map((p, i) => (
            <div key={i} className="nz-row" data-testid="boss-mon">
              <span className="l"><div>{speciesName(p.speciesId)}</div></span>
              <span className="mono muted small">Lv {p.level}</span>
            </div>
          ))}
          {run.rules.levelCap ? <p className="nz-note info">Level cap rule on: keep your team at or under Lv {boss.cap} until this fight is won.</p> : null}
        </>
      ) : (
        <p className="nz-pad muted">Every boss is down.</p>
      )}
    </Frame>
  )
}

/** The screen: waits for the trainer bundle, then shows the prep. */
export function PrepScreen({ run, onBack }: { run: Run; onBack: () => void }) {
  const bosses = useBosses(run.game)
  if (!bosses) return <Frame name="prep"><TopBar title="Next battle" onBack={onBack} /><p className="nz-pad muted">Loading trainers…</p></Frame>
  return <PrepBody run={run} bosses={bosses} onBack={onBack} />
}
