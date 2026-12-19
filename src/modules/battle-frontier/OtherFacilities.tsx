import { useNav } from '../nav/navContext'
import { Article, ArticleNav, FacilityIndex, IndexEntry, SharedLinks } from './article'
import { useFacilityView, type FacilityView } from './useFacilityView'
import { FacilityArt, TeamCards } from './FrontierCards'
import { Kv, Num, SpeciesLink } from './parts'
import {
  GEN4_BANNED,
  GEN4_ENTRY,
  GEN4_FACILITIES,
  HGSS_EXTRA_BAN,
  HGSS_FLAG,
  HGSS_FLAG_SHORT,
  type Gen4Facility,
  type Gen4Game,
} from './reference/gen4'
import { gen4BrainTeams } from './reference/gen4Brains'
import { useTrainerPartition } from './reference/useTrainerPartition'
import { InfoTip } from '../../components/ds/InfoTip'

/**
 * Facilities for Platinum and HeartGold/SoulSilver (HGSS flagged as reusing
 * Platinum): the same index, article and shared view as Emerald's
 * (Facilities.tsx, article.tsx), from reference/gen4.ts. The Brain's teams are
 * the Trainer Dex partition's, as Brains draws them.
 */
export function Gen4Facilities({ game }: { game: Gen4Game }) {
  const [view, go, ref] = useFacilityView()
  const flag = game === 'heartgold-soulsilver' && (
    <p className="bf-flag" data-layout="frontier-flag" data-testid="frontier-hgss-flag">
      {HGSS_FLAG_SHORT}
      <InfoTip label="About HeartGold/SoulSilver">
        <p>{HGSS_FLAG}</p>
      </InfoTip>
    </p>
  )
  const current = view.kind === 'facility' ? GEN4_FACILITIES.find((f) => f.id === view.id) : undefined
  return (
    <div className="bf-facilities" data-layout="facilities" data-view={view.kind} data-game={game} ref={ref}>
      {flag}
      {current ? (
        <Gen4Article key={current.id} f={current} game={game} go={go} />
      ) : view.kind === 'shared' ? (
        <>
          <ArticleNav facilities={GEN4_FACILITIES} go={go} />
          <Gen4Shared game={game} />
        </>
      ) : (
        <FacilityIndex
          intro={`${GEN4_ENTRY[game]} Five facilities, each with a Frontier Brain who awards the Silver and Gold Prints.`}
          entries={GEN4_FACILITIES.map((f) => (
            <IndexEntry
              key={f.id}
              game={game}
              id={f.id}
              name={f.name}
              lead={f.rule}
              facts={[['Brain', `${f.brain.title} ${f.brain.name}`]]}
              open={() => go({ kind: 'facility', id: f.id })}
            />
          ))}
          shared={
            <SharedLinks
              go={go}
              links={[
                { focus: 'frontier-symbols', label: 'Prints', hint: 'Silver and Gold Print per facility' },
                { focus: 'frontier-entry', label: 'Entry', hint: 'Where the Frontier is and when it opens' },
                {
                  focus: 'frontier-banned',
                  label: `Banned species (${GEN4_BANNED.length + (game === 'heartgold-soulsilver' ? 1 : 0)})`,
                  hint: 'Not accepted by any facility',
                },
              ]}
            />
          }
        />
      )}
    </div>
  )
}

function Gen4Article({ f, game, go }: { f: Gen4Facility; game: Gen4Game; go: (v: FacilityView) => void }) {
  const { setModule } = useNav()
  return (
    <Article
      id={f.id}
      title={f.name}
      nav={<ArticleNav current={f.id} facilities={GEN4_FACILITIES} go={go} />}
      info={f.rule}
      main={
        <>
          {f.mechanic && (
            <section data-layout="facility-mechanic" aria-label={f.mechanic[0]}>
              <h3 className="bf-section-title">
                {f.mechanic[0]}
                <InfoTip label={f.mechanic[0]} testId="facility-mechanic-info">
                  <p className="bf-lead">{f.mechanic[1]}</p>
                </InfoTip>
              </h3>
            </section>
          )}
          <section data-layout="facility-bp" aria-label="Battle Points">
            <h3 className="bf-section-title">Battle Points</h3>
            <Kv layout="facility-bp-rows" rows={f.bp.map(([k, v]) => [k.replace(/^BP · /, ''), v])} />
          </section>
        </>
      }
      infobox={
        <>
          <FacilityArt game={game} facility={f.id} size="infobox" />
          <Kv
            layout="facility-facts"
            rows={[
              ['Party', f.party],
              ['Challenge', f.challenge],
              ['Level', f.level],
              ['Brain', `${f.brain.title} ${f.brain.name}`],
            ]}
          />
        </>
      }
      brain={
        <>
          <h3 className="bf-section-title">
            Frontier Brain · {f.brain.title} {f.brain.name}
          </h3>
          <p data-layout="brain-appearances">
            Silver Print at battle <Num n={f.silver} />. Gold Print at battle <Num n={f.gold} />.
            {f.brainWhen ? ` ${f.brainWhen}.` : ''}{' '}
            <button type="button" className="bf-link bf-strong" data-testid="facility-all-brains" onClick={() => setModule('frontier-brains')}>
              All Brains
            </button>
          </p>
          <Gen4BrainTeams f={f} game={game} />
        </>
      }
    />
  )
}

/** A Gen 4 Brain's Silver and Gold Print teams, or why there is no fixed one. Shared with Gen4Brains. */
export function Gen4BrainTeams({ f, game }: { f: Gen4Facility; game: Gen4Game }) {
  const load = useTrainerPartition(game)
  if (load.status === 'loading') return <p className="bf-muted">Loading the Trainer Dex…</p>
  if (load.status === 'error')
    return (
      <p className="bf-notice" role="alert">
        Could not load the Trainer Dex: {load.message}.{' '}
        <button type="button" className="bf-link" onClick={load.retry}>
          Try again
        </button>
      </p>
    )
  const facility = load.partition.facilities.find((x) => x.id === 'battle-frontier')
  const teams = facility ? gen4BrainTeams(facility, f.id) : { silver: [], gold: [] }
  if (!teams.silver.length && !teams.gold.length) return <p data-layout="brain-generated">{f.brainTeam}.</p>
  const label = (print: string, n: number) =>
    n === 3 ? `${print} Print team` : `${print} Print: three of these ${n} sets, two per Pokémon`
  return (
    <div className="bf-teams" data-layout="brain-teams">
      <div data-layout="brain-print" data-print="silver">
        <TeamCards team={teams.silver} generation={4} label={label('Silver', teams.silver.length)} testId="team-silver" />
      </div>
      <div data-layout="brain-print" data-print="gold">
        <TeamCards team={teams.gold} generation={4} label={label('Gold', teams.gold.length)} testId="team-gold" />
      </div>
    </div>
  )
}

function Gen4Shared({ game }: { game: Gen4Game }) {
  return (
    <section className="bf-shared bf-shared-g4" data-layout="frontier-shared" aria-label="Across the Frontier">
      <h2 className="bf-name" style={{ gridArea: 'title' }}>
        Across the Frontier
      </h2>
      <div style={{ gridArea: 'symbols' }} data-layout="frontier-symbols">
        <p className="bf-sec">Prints</p>
        <div className="bf-tw">
          <table className="bf-t">
            <thead>
              <tr>
                <th>Facility</th>
                <th>Brain</th>
                <th>Silver</th>
                <th>Gold</th>
              </tr>
            </thead>
            <tbody>
              {GEN4_FACILITIES.map((f) => (
                <tr key={f.id}>
                  <td>{f.name}</td>
                  <td>{f.brain.name}</td>
                  <td>
                    battle <Num n={f.silver} />
                  </td>
                  <td>
                    battle <Num n={f.gold} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ gridArea: 'levels' }} data-layout="frontier-entry">
        <p className="bf-sec">Entry</p>
        <Kv
          rows={[
            ['Opens', GEN4_ENTRY[game]],
            ['Prints', 'Silver, then Gold, at the battles above'],
          ]}
        />
      </div>
      <div style={{ gridArea: 'banned' }} data-layout="frontier-banned">
        <p className="bf-sec">Banned species ({GEN4_BANNED.length + (game === 'heartgold-soulsilver' ? 1 : 0)})</p>
        <p className="bf-banned">
          {GEN4_BANNED.map((id) => (
            <SpeciesLink key={id} id={id} generation={4} />
          ))}
          {game === 'heartgold-soulsilver' && <span>{HGSS_EXTRA_BAN}</span>}
        </p>
      </div>
    </section>
  )
}
