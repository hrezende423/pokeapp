import { InfoTip } from '../../components/ds/InfoTip'
import type { ReactNode } from 'react'
import { useNav } from '../nav/navContext'
import { Article, ArticleNav, FacilityIndex, IndexEntry, SharedLinks } from './article'
import { useFacilityView, type FacilityView } from './useFacilityView'
import type { FacilityId, FrontierData, ShopClerk } from './data'
import { FacilityArt, TeamCards } from './FrontierCards'
import { bpSummary, FACILITY_ORDER, FORMAT_LABEL, partyText, SET_TEXT } from './format'
import { Appearance, Kv, Muted, Num, Repeat, SpeciesLink } from './parts'

/**
 * Facilities, Emerald: the index of the seven facilities, one facility as an
 * article, and what the Frontier shares (symbols, level rules, banned species,
 * Battle Points and the BP shop) one click down. Every value is the loader's;
 * the layout is the approved redesign mockups' (frontier-redesign-facilities,
 * frontier-redesign-facility). Trainer Hill is not a Frontier facility: it has
 * its own screen (Trainer Hill & Tower).
 */
export function Facilities({ data }: { data: FrontierData }) {
  const [view, go, ref] = useFacilityView()
  const facilities = FACILITY_ORDER.map((id) => data.facilities().find((f) => f.id === id)).filter((f) => f != null)
  return (
    <div className="bf-facilities" data-layout="facilities" data-view={view.kind} ref={ref}>
      {view.kind === 'facility' ? (
        <FacilityArticle key={view.id} id={view.id as FacilityId} data={data} go={go} />
      ) : view.kind === 'shared' ? (
        <>
          <ArticleNav facilities={facilities} go={go} />
          <SharedSection data={data} />
        </>
      ) : (
        <FacilityIndex
          intro="After the Hall of Fame, the Battle Frontier opens on its own island. Seven facilities, each with a Frontier Brain who awards the Silver and Gold Symbols."
          entries={facilities.map((f) => {
            const b = data.brains().find((x) => x.facility === f.id)
            return (
              <IndexEntry
                key={f.id}
                game="emerald"
                id={f.id}
                name={f.name}
                lead={f.rules}
                facts={[
                  ['Formats', f.formats.map((x) => FORMAT_LABEL[x.id]).join(' · ')],
                  ...(b ? [['Brain', `${b.title} ${b.name}`] as [string, string]] : []),
                ]}
                open={() => go({ kind: 'facility', id: f.id })}
              />
            )
          })}
          shared={
            <SharedLinks
              go={go}
              links={[
                { focus: 'frontier-symbols', label: 'Symbols', hint: 'Silver and Gold Symbol per facility' },
                { focus: 'frontier-levels', label: 'Level 50 and Open Level', hint: 'How opponents are levelled' },
                {
                  focus: 'frontier-banned',
                  label: `Banned species (${data.bannedSpecies().length})`,
                  hint: 'Not accepted by any facility',
                },
                {
                  focus: 'frontier-bp-shop',
                  label: `Battle Points shop (${data.bpShop().length})`,
                  hint: 'Four clerks, one price list',
                },
              ]}
            />
          }
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ one facility */

function FacilityArticle({ id, data, go }: { id: FacilityId; data: FrontierData; go: (v: FacilityView) => void }) {
  const { setModule } = useNav()
  const f = data.facilities().find((x) => x.id === id)
  const b = data.brains().find((x) => x.facility === id)
  if (!f || !b) return null
  const unit = id === 'dome' ? 'tournament' : 'set'
  const bpRows: [string, ReactNode][] = f.formats.map((x) => {
    const table = Array.from({ length: 30 }, (_, k) => data.bpAward({ facility: id, format: x.id, completedSets: k + 1 })?.base ?? 0)
    return [FORMAT_LABEL[x.id], bpSummary(table, unit)]
  })
  const brainBonus = data.bpAward({ facility: id, format: 'singles', completedSets: 1, brain: true })?.brainBonus ?? 0
  const facilities = FACILITY_ORDER.map((x) => ({ id: x, name: data.facilities().find((g) => g.id === x)?.name ?? x }))
  return (
    <Article
      id={id}
      title={f.name}
      nav={<ArticleNav current={id} facilities={facilities} go={go} />}
      info={f.rules}
      main={
        <>
          <section data-layout="facility-bp" aria-label="Battle Points">
            <h3 className="bf-section-title">Battle Points</h3>
            <Kv
              layout="facility-bp-rows"
              rows={[
                ...bpRows,
                ['Brain win', `+${brainBonus} on top of the ${unit}’s award`],
                [
                  'Balance cap',
                  <>
                    <Num n={data.addBattlePoints(9999, 1)} /> BP
                  </>,
                ],
              ]}
            />
          </section>
        </>
      }
      infobox={
        <>
          <FacilityArt game="emerald" facility={id} size="infobox" />
          <Kv
            layout="facility-facts"
            rows={[
              ['Formats', f.formats.map((x) => FORMAT_LABEL[x.id]).join(' · ')],
              ['Party', partyText(f)],
              ['Challenge', SET_TEXT[f.unit](f)],
              ['Symbol', b.symbolName],
            ]}
          />
        </>
      }
      brain={
        <>
          <h3 className="bf-section-title">
            Frontier Brain · {b.title} {b.name}
          </h3>
          <p data-layout="brain-appearances">
            Silver at <Appearance a={b.silver} />. Gold at <Appearance a={b.gold} />, then <Repeat b={b} />. IVs{' '}
            <Num n={b.ivs.silver} /> (Silver) and <Num n={b.ivs.gold} /> (Gold) in every stat.{' '}
            <button type="button" className="bf-link bf-strong" data-testid="facility-all-brains" onClick={() => setModule('frontier-brains')}>
              All Brains
            </button>
          </p>
          {b.teamKind === 'fixed' && b.teams ? (
            <div className="bf-teams" data-layout="brain-teams">
              <TeamCards team={b.teams.silver} generation={3} iv={b.ivs.silver} label="Silver Symbol team" testId="team-silver" />
              <TeamCards team={b.teams.gold} generation={3} iv={b.ivs.gold} label="Gold Symbol team" testId="team-gold" />
            </div>
          ) : (
            <p data-layout="brain-generated">
              No fixed team
              <InfoTip label="About this Brain’s team">
                <p>
                  Each time, {b.name} draws three sets from the rental range of your current set, as a regular opponent
                  does. The ranges are under Brains.
                </p>
              </InfoTip>
            </p>
          )}
        </>
      }
    />
  )
}

/* ------------------------------------------------------------------ across the Frontier */

const CLERKS: [ShopClerk, string, string][] = [
  ['decor-1', 'd1', 'Dolls and cushions'],
  ['decor-2', 'd2', 'Large dolls'],
  ['vitamins', 'vit', 'Vitamins'],
  ['hold-items', 'hold', 'Hold items'],
]

function SharedSection({ data }: { data: FrontierData }) {
  const facilityName = (id: FacilityId) => data.facilities().find((f) => f.id === id)?.name ?? id
  const brains = new Map(data.brains().map((b) => [b.facility, b]))
  const open = data.trainerPoolForStreak({ facility: 'tower', levelMode: 'open', streak: 0 }).level
  const factoryOpen = data.trainerPoolForStreak({ facility: 'factory', levelMode: 'open', streak: 0 }).level
  const openMin = open.mode === 'open' ? open.min : 0
  const factoryMin = factoryOpen.mode === 'open' ? factoryOpen.min : 0
  const openOnly = data.sets().filter((s) => s.openOnly)
  const banned = data.bannedSpecies()
  const brainBonus = data.bpAward({ facility: 'tower', format: 'singles', completedSets: 1, brain: true })?.brainBonus ?? 0
  const shop = data.bpShop()

  return (
    <section className="bf-shared" data-layout="frontier-shared" aria-label="Across the Frontier">
      <h2 className="bf-name" style={{ gridArea: 'title' }}>
        Across the Frontier
      </h2>
      <div style={{ gridArea: 'symbols' }} data-layout="frontier-symbols">
        <p className="bf-sec">Symbols</p>
        <div className="bf-tw">
          <table className="bf-t">
            <thead>
              <tr>
                <th>Facility</th>
                <th>Symbol</th>
                <th>Silver</th>
                <th>Gold</th>
              </tr>
            </thead>
            <tbody>
              {FACILITY_ORDER.map((id) => {
                const b = brains.get(id)
                if (!b) return null
                return (
                  <tr key={id}>
                    <td>{facilityName(id)}</td>
                    <td>{b.symbolName}</td>
                    <td>
                      <Appearance a={b.silver} />
                    </td>
                    <td>
                      <Appearance a={b.gold} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ gridArea: 'levels' }} data-layout="frontier-levels">
        <p className="bf-sec">Level 50 and Open Level</p>
        <Kv
          rows={[
            [
              'Level 50',
              `Opponents are level 50. The ${openOnly.length} sets from #${openOnly[0]?.index} to #${openOnly.at(-1)?.index} are never drawn.`,
            ],
            [
              'Open Level',
              `Opponents match your highest-level Pokémon, at least ${openMin}. Battle Factory: always ${factoryMin}, because the rentals are level ${factoryMin}.`,
            ],
          ]}
        />
      </div>
      <div style={{ gridArea: 'banned' }} data-layout="frontier-banned">
        <p className="bf-sec">Banned species ({banned.length})</p>
        <p className="bf-banned">
          {banned.map((id) => (
            <SpeciesLink key={id} id={id} />
          ))}
        </p>
      </div>
      <div style={{ gridArea: 'bprules' }} data-layout="frontier-bp-rules">
        <p className="bf-sec">Battle Points</p>
        <Kv
          rows={[
            ['Brain win', `+${brainBonus} on top of the set’s award`],
            [
              'Balance cap',
              <>
                <Num n={data.addBattlePoints(9999, 1)} /> BP
              </>,
            ],
          ]}
        />
      </div>
      <div className="bf-shop" data-layout="frontier-bp-shop">
        {CLERKS.map(([clerk, area, title]) => {
          const entries = shop.filter((e) => e.clerk === clerk)
          return (
            <div key={clerk} style={{ gridArea: area }} data-layout="bp-shop-clerk" data-clerk={clerk}>
              <p className="bf-sec">
                {title} ({entries.length})
              </p>
              <table className="bf-t">
                <tbody>
                  {entries.map((e) => (
                    <tr key={`${e.name}-${e.price}`}>
                      <td>{e.name}</td>
                      <td className="bf-r bf-nw">
                        <Num n={e.price} /> <Muted>BP</Muted>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        })}
      </div>
    </section>
  )
}
