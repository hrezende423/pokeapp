import { useCallback, useMemo, type ReactNode } from 'react'
import { getEggGroup, listSpecies } from '../../data'
import type { EggGroup, Species } from '../../data'
import { genderFooterLine, type SpeciesCardFooter } from '../../components/speciesCardFooters'
import { useDexSelection, useNav } from '../nav/navContext'
import { useVersionGroup } from '../version-group/context'
import { DataTable, type Column } from '../../components/DataTable'
import { DexPageShell } from './DexPageShell'
import { EntityDetailPage } from './EntityDetailPage'
import { BREEDING_INTRODUCED_IN_GENERATION, eggGroupEntries, speciesEntries } from './entrySources'

/**
 * Egg groups, as a dex.
 *
 * Same two components as the Abilitydex: the ledger list, then the shared detail
 * page with a species grid. The only real work here is the membership join, which
 * is Species.egg_group_ids read the other way round.
 *
 * Generation-gated as one rule rather than per entry: breeding arrived whole in
 * Generation 2 and no egg group has been added or removed inside Gen 1-4, so
 * there is no per-entry signal to consult.
 *
 * NO FILTERS AND NO SORT, and that is a decision rather than an omission. The
 * dex-wide filter/sort pass gave every other dex a declared config; an egg group
 * record is `{ id, name, display_name }` and nothing else, so there is no field
 * to filter on and nothing but the name and the id to order by -- both of which
 * a fifteen-row list already shows at a glance. The name search it has is the
 * whole useful query. If a member COUNT filter or a sort by member count is ever
 * wanted, the count is already computed below and would be two lines here.
 *
 * THE CARDS SHOW EGG GROUPS, NOT ABILITIES. On every other page the shared card's
 * bottom line is the species' abilities; here it is the species' egg groups,
 * because on a page about one egg group the useful thing to know about Bulbasaur
 * is that it is also in Grass. Each is a control that opens that group, so the
 * page cross-navigates: Monster -> Bulbasaur's card -> Grass. That is the
 * `footer` prop on SpeciesCardGrid, not a second card component.
 */

/** Members of an egg group in this generation, in national dex order. */
function membersOf(groupId: number, generationFilter: (id: number) => boolean): Species[] {
  return listSpecies().filter(
    (s) => (s.egg_group_ids ?? []).includes(groupId) && generationFilter(s.id),
  )
}

/**
 * Egg groups for one species, then its gender split, each group opening that
 * group.
 *
 * THE GENDER LINE IS HERE AND NOWHERE ELSE, which is the point: on a page about
 * breeding it is the fact you came for, and on a page about a move it is noise.
 * It comes from the shared `genderRatio` helper, so this line, the species
 * page's bar and the Pokedex list view's column are one derivation.
 *
 * Built per render from the currently-open group's selector rather than being a
 * module constant, because it has to close over "what happens when you click
 * Grass" -- which is this dex's own selection setter.
 */
function eggGroupsFooter(onSelectGroup: (id: number) => void): SpeciesCardFooter {
  return (species) => {
    const ids = species.egg_group_ids ?? []
    if (ids.length === 0) return genderFooterLine(species)
    return (
      <>
        <span
          className="species-card-egg-groups"
          data-testid={`species-card-egg-groups-${species.id}`}
        >
          {ids.map((id, i) => {
            const group = getEggGroup(id)
            return (
              <span key={id}>
                {i > 0 && <span className="species-card-egg-sep">·</span>}
                <button
                  type="button"
                  className="species-card-egg-group"
                  data-testid={`species-card-egg-group-${species.id}-${id}`}
                  data-egg-group-id={id}
                  onClick={() => onSelectGroup(id)}
                >
                  {group?.display_name ?? String(id)}
                </button>
              </span>
            )
          })}
        </span>
        {genderFooterLine(species)}
      </>
    )
  }
}

export function Breedingdex() {
  const { generation, isAll } = useVersionGroup()
  const [, selectSpecies] = useDexSelection('pokedex')
  const [, selectGroup] = useDexSelection('breedingdex')
  const nav = useNav()

  const entries = useMemo(() => eggGroupEntries({ generation, isAll }), [generation, isAll])

  // Species scope follows the same rule the Pokedex list uses, so a Gen 2
  // selection cannot list a Gen 4 species among a group's members.
  const inGeneration = useMemo(() => {
    const scoped = new Set(
      // speciesEntries is the one source for "which species does this era have";
      // reading it here rather than re-deriving keeps the two in agreement.
      speciesEntries({ generation, isAll }).map((s) => s.id),
    )
    return (id: number) => scoped.has(id)
  }, [generation, isAll])

  const counts = useMemo(() => {
    const map = new Map<number, number>()
    for (const group of entries) map.set(group.id, membersOf(group.id, inGeneration).length)
    return map
  }, [entries, inGeneration])

  /* A table with sortable headers (owner, 2026-10-10): the group, and how many
     species of the selected generation are in it. Initial order is the bundle's. */
  const columns: Column<EggGroup>[] = [
    { key: 'name', label: 'Egg group', width: '12rem', sortValue: (g) => g.display_name },
    {
      key: 'members',
      label: 'Species',
      width: '5.5rem',
      numeric: true,
      sortValue: (g) => counts.get(g.id) ?? 0,
      render: (g) => (
        <span className="num" data-testid={`breedingdex-members-${g.id}`}>
          {counts.get(g.id) ?? 0}
        </span>
      ),
    },
  ]

  return (
    <DexPageShell
      dexId="breedingdex"
      entries={entries}
      entryId={(group) => group.id}
      stepLabel={(group) => group.display_name}
      gatedMessage={
        entries.length === 0
          ? `Breeding did not exist in Generation ${generation}. Egg groups arrived in Generation ${BREEDING_INTRODUCED_IN_GENERATION} — pick a Generation ${BREEDING_INTRODUCED_IN_GENERATION}+ game to browse them.`
          : undefined
      }
      list={({ entries: visible, onSelect }) => (
        <DataTable
          rows={visible}
          columns={columns}
          rowKey={(g) => g.id}
          onRowClick={(g) => onSelect(g.id)}
          testId="breedingdex-rows"
          emptyNote="No egg group matches that search."
          plain
        />
      )}
      detail={({ entry, onBack, stepper }) => (
        <EggGroupDetail
          key={entry.id}
          group={entry}
          generation={generation}
          members={membersOf(entry.id, inGeneration)}
          onBack={onBack}
          stepper={stepper}
          onSelectGroup={selectGroup}
          onSelectSpecies={(id) => {
            selectSpecies(id)
            nav.setModule('pokedex')
          }}
        />
      )}
    />
  )
}

function EggGroupDetail({
  group,
  generation,
  members,
  onBack,
  stepper,
  onSelectGroup,
  onSelectSpecies,
}: {
  group: EggGroup
  generation: number
  members: Species[]
  onBack: () => void
  stepper: ReactNode
  onSelectGroup: (id: number) => void
  onSelectSpecies: (id: number) => void
}) {
  // Memoised so the 63 cards in Monster are not each handed a new footer
  // function on every render of the page.
  const footer = useCallback(() => eggGroupsFooter(onSelectGroup), [onSelectGroup])()
  return (
    <EntityDetailPage
      testId="breedingdex-detail"
      entryId={group.id}
      onBack={onBack}
      stepper={stepper}
      backLabel="All egg groups"
      title={group.display_name}
      titleTestId="breedingdex-name"
      meta={
        <span data-testid="breedingdex-member-count">
          <span className="num">{members.length}</span> species in Generation{' '}
          <span className="num">{generation}</span>
        </span>
      }
      // No sub-grouping: egg groups have no sub-categories the way move learning
      // does, so this is the single-section case of the same template.
      sections={[{ entries: members.map((species) => ({ species })) }]}
      generation={generation}
      footer={footer}
      onSelectSpecies={onSelectSpecies}
    >
      {members.length === 0 && (
        <p className="subtitle" data-testid="breedingdex-members-none">
          No species in Generation {generation} belongs to this egg group.
        </p>
      )}
    </EntityDetailPage>
  )
}
