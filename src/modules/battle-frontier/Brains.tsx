import { useState, type ReactNode } from 'react'
import type { FacilityId, FrontierBrain, FrontierData } from './data'
import { TeamCards } from './FrontierCards'
import { FACILITY_ORDER } from './format'
import { Appearance, Kv, Num, Range, Repeat } from './parts'
import { InfoTip } from '../../components/ds/InfoTip'

/**
 * Brains, Emerald: the seven Frontier Brains as a rail, one Brain at a time
 * (module-local state, never a back step): when it is met, and its Silver and
 * Gold teams as Team Library cards, or for Noland the rule that generates his
 * team. The layout is the approved redesign mockup's (frontier-redesign-brains).
 */
export function Brains({ data }: { data: FrontierData }) {
  const brains = FACILITY_ORDER.map((id) => data.brains().find((b) => b.facility === id)).filter((b) => b != null)
  const facilityName = (id: FacilityId) => data.facilities().find((f) => f.id === id)?.name ?? id
  const [picked, setPicked] = useState<FacilityId>(brains[0]?.facility ?? 'tower')
  const b = brains.find((x) => x.facility === picked) ?? brains[0]
  if (!b) return null
  return (
    <BrainLayout
      rail={brains.map((x) => ({ id: x.facility, name: x.name, place: facilityName(x.facility).replace(/^Battle /, '') }))}
      picked={b.facility}
      pick={(id) => setPicked(id as FacilityId)}
    >
      <BrainBody b={b} data={data} facility={facilityName(b.facility)} />
    </BrainLayout>
  )
}

/** The rail and the selected Brain beside it; Gen4Brains uses the same layout. */
export function BrainLayout({
  rail,
  picked,
  pick,
  children,
}: {
  rail: { id: string; name: string; place: string }[]
  picked: string
  pick: (id: string) => void
  children: ReactNode
}) {
  return (
    <div className="bf-brains" data-layout="brains">
      <nav className="bf-rail" data-layout="brain-rail" aria-label="Frontier Brains" style={{ gridArea: 'rail' }}>
        {rail.map((r) => (
          <button
            key={r.id}
            type="button"
            className="bf-rail-item"
            aria-current={r.id === picked ? 'true' : undefined}
            data-testid={`brain-pick-${r.id}`}
            onClick={() => pick(r.id)}
          >
            <span>{r.name}</span> <span className="bf-muted">{r.place}</span>
          </button>
        ))}
      </nav>
      <div className="bf-brain-body" data-layout="brain-body" style={{ gridArea: 'body' }}>
        {children}
      </div>
    </div>
  )
}

/** The Brain's name and title, then its facts. */
export function BrainHead({ name, meta, facts }: { name: string; meta: string; facts: [string, ReactNode][] }) {
  return (
    <>
      <header className="bf-brain-head" data-layout="brain-head">
        <h2 className="bf-name bf-article-title">{name}</h2>
        <span className="bf-meta bf-muted">{meta}</span>
      </header>
      <Kv rows={facts} layout="brain-facts" />
    </>
  )
}

function BrainBody({ b, data, facility }: { b: FrontierBrain; data: FrontierData; facility: string }) {
  return (
    <section className="bf-brain" data-layout="brain" data-facility={b.facility} aria-label={b.name}>
      <BrainHead
        name={b.name}
        meta={`${b.title} · ${facility}`}
        facts={[
          ['Symbol', b.symbolName],
          ['Silver', <Appearance a={b.silver} />],
          [
            'Gold',
            <>
              <Appearance a={b.gold} />, then <Repeat b={b} />
            </>,
          ],
          ['Format', 'Singles only'],
        ]}
      />
      {b.teamKind === 'fixed' && b.teams ? (
        <div className="bf-teams" data-layout="brain-teams">
          <TeamCards
            key={`${b.facility}-silver`}
            team={b.teams.silver}
            generation={3}
            iv={b.ivs.silver}
            label={`Silver Symbol team · IVs ${b.ivs.silver}`}
            testId="team-silver"
          />
          <TeamCards
            key={`${b.facility}-gold`}
            team={b.teams.gold}
            generation={3}
            iv={b.ivs.gold}
            label={`Gold Symbol team · IVs ${b.ivs.gold}`}
            testId="team-gold"
          />
        </div>
      ) : (
        <GeneratedTeam b={b} data={data} />
      )}
    </section>
  )
}

/** Noland: no fixed team. The rule, then the rental range he draws from per set, one click down. */
function GeneratedTeam({ b, data }: { b: FrontierBrain; data: FrontierData }) {
  const rows = Array.from({ length: 8 }, (_, c) => {
    const lv = data.trainerPoolForStreak({ facility: 'factory', levelMode: 'lv50', streak: c * 7 }).factorySetRange
    const op = data.trainerPoolForStreak({ facility: 'factory', levelMode: 'open', streak: c * 7 }).factorySetRange
    return { c, lv, op, from: c * 7 + 1, last: c === 7 }
  })
  return (
    <div className="bf-stack bf-generated" data-layout="brain-generated">
      <p className="bf-lead">
        No fixed team
        <InfoTip label="About Noland’s team">
          <p>
            Each time, Noland draws three sets from the rental range of your current set, exactly as a regular Factory
            opponent does (no Unown, no repeated species or held item).
          </p>
          <p>
            The table team listed for him in the game data (Metang, Skarmory, Aggron) is Steven’s multi-battle team and
            is never used here.
          </p>
        </InfoTip>
        . IVs <Num n={b.ivs.silver} /> at battle <Num n={b.silver.battle} />, <Num n={b.ivs.gold} /> at battle{' '}
        <Num n={b.gold.battle} /> and after.
      </p>
      <details className="bf-disclosure" data-layout="brain-ranges">
        <summary data-testid="brain-ranges-open">Rental ranges by set</summary>
        <div className="bf-tw">
          <table className="bf-t">
            <thead>
              <tr>
                <th>Battles</th>
                <th className="bf-r">Lv50 sets</th>
                <th className="bf-r">Count</th>
                <th className="bf-r">Open Level sets</th>
                <th className="bf-r">Count</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, lv, op, from, last }) => (
                <tr key={c}>
                  <td>
                    {/* Mono on the numbers only: "on" is a word. */}
                    {last ? (
                      <>
                        <Num n={from} /> on
                      </>
                    ) : (
                      <Range from={from} to={from + 6} />
                    )}
                  </td>
                  <td className="bf-r bf-mono">{lv && `#${lv.from}–#${lv.to}`}</td>
                  <td className="bf-r bf-mono">{lv && lv.to - lv.from + 1}</td>
                  <td className="bf-r bf-mono">{op && `#${op.from}–#${op.to}`}</td>
                  <td className="bf-r bf-mono">{op && op.to - op.from + 1}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
