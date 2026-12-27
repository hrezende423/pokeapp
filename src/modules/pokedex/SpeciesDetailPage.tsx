/**
 * The species detail page: a sticky hero on the left, one long column on the right.
 *
 * THE WHOLE PAGE SCROLLS, in one ScrollArea holding both columns. The hero, with
 * the back link and the previous/next arrows, is position: sticky inside it, so it
 * stays under the nav while the right column (header, tabs, tab content) moves.
 *
 * The hero still draws its Figma frame (57:837) at percentages of its own box. The
 * right column no longer scales with the window: see "species page" in pokedex.css.
 *
 * The header and the tabs sit outside the tab switch, so changing tab never
 * remounts them. Only one tab is mounted at a time.
 *
 * NO PER-SPECIES TINT and NO FLOATING DRAWER, both settled: the page is flat
 * --surface like every other.
 */

import { IconArrowLeft, IconChevronLeft, IconChevronRight } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { speciesEntries } from '../dex/entrySources'
import { ScrollArea } from '../../components/ScrollArea'
import { scrollKey } from '../../components/scrollMemory'
import { Tabs } from '../../components/ds/Navigation'
import { getSpecies } from '../../data'
import type { Species } from '../../data'
import { SpeciesBanner } from './SpeciesBanner'
import { SpeciesDescriptionTab } from './SpeciesDescriptionTab'
import { SpeciesEvolutionTab } from './SpeciesEvolutionTab'
import { SpeciesHero } from './SpeciesHero'
import { SpeciesInfoTab } from './SpeciesInfoTab'
import { SpeciesLearnsetTab } from './SpeciesLearnsetTab'
import { SpeciesSpritesTab } from './SpeciesSpritesTab'
import { useSpeciesGameScope } from './useSpeciesGameScope'
import { useVersionGroup } from '../version-group/context'

/**
 * Tab order is meaningful: Info is what most visits want, Sprites is the
 * browse-for-fun one and goes last.
 */
const TABS = ['Info', 'Evolution', 'Learnset', 'Description', 'Sprites'] as const
export type SpeciesTab = (typeof TABS)[number]

const defaultVariety = (species: Species) =>
  species.varieties.find((v) => v.is_default) ?? species.varieties[0]

/** A previous/next arrow: the neighbour's number and name on hover, disabled at either end of the dex. */
function StepButton({ dir, id, onStep }: { dir: 'prev' | 'next'; id: number | null; onStep: (id: number) => void }) {
  const Icon = dir === 'prev' ? IconChevronLeft : IconChevronRight
  const word = dir === 'prev' ? 'Previous' : 'Next'
  const name = id == null ? null : getSpecies(id)?.display_name
  return (
    <button
      type="button"
      className="species-page-step-button"
      data-testid={`species-page-${dir}`}
      disabled={id == null}
      aria-label={id == null ? `${word} Pokémon` : `${word} Pokémon: #${id} ${name ?? ''}`.trim()}
      title={id == null ? undefined : `#${id} ${name ?? ''}`.trim()}
      onClick={() => id != null && onStep(id)}
    >
      <Icon size={20} stroke={1.5} aria-hidden focusable="false" />
    </button>
  )
}

export function SpeciesDetailPage({
  speciesId,
  initialTab = 'Info',
  onBack,
  onSelectSpecies,
  onStepSpecies,
  onSelectEggGroup,
  onSelectMove,
}: {
  speciesId: number
  /** The tab to open on: the arrows carry the one the reader was on, anything else opens on Info. */
  initialTab?: SpeciesTab
  onBack: () => void
  /** The previous/next arrows: the neighbour's id and the tab to keep. */
  onStepSpecies?: (id: number, tab: SpeciesTab) => void
  /** Opening another species from the evolution chart. */
  onSelectSpecies?: (id: number) => void
  /** Cross-navigation into the Breedingdex, from the Info tab's egg groups. */
  onSelectEggGroup?: (id: number) => void
  /** Cross-navigation into the Movedex, from a move name on the Learnset tab. */
  onSelectMove?: (moveId: number) => void
}) {
  const [tab, setTab] = useState<SpeciesTab>(initialTab)
  const { generation, isAll, versionGroup } = useVersionGroup()
  const neighbours = useMemo(() => {
    const ids = speciesEntries({ generation, isAll }).map((s) => s.id).sort((a, b) => a - b)
    const at = ids.indexOf(speciesId)
    return at < 0 ? { prev: null, next: null } : { prev: ids[at - 1] ?? null, next: ids[at + 1] ?? null }
  }, [generation, isAll, speciesId])
  /*
    THE PAGE OWNS THE GAME SCOPE, not the tabs that show it. The Learnset tab's own
    generation control drives it, and the Info tab reads it as the fallback for its
    locations section when the app selector is on "All". Held here because only one
    tab is mounted at a time -- state inside a tab would reset every time you left
    it.
  */
  const gameScope = useSpeciesGameScope(speciesId)
  const species = getSpecies(speciesId)

  if (!species) {
    return (
      <p className="subtitle" data-testid="species-page-missing">
        No species {speciesId} in the bundle.
      </p>
    )
  }

  const variety = defaultVariety(species)

  return (
    <div className="species-page" data-testid="species-page" data-species-id={species.id}>
      <ScrollArea
        className="species-page-scroll"
        testId="species-page-scroll"
        /* By species and by tab: an offset on one says nothing about another. */
        memoryKey={scrollKey('species-page', species.id, tab)}
        /* The hint takes room below the columns, which would push the sticky hero up at the end. */
        hint={false}
      >
        <div className="species-page-inner">
          <div className="species-page-cols" data-layout="species-cols">
            <div
              className="species-page-pinned"
              data-testid="species-page-pinned"
              data-layout="species-hero"
            >
              <div className="species-page-herobar" data-layout="species-herobar">
                <button
                  type="button"
                  className="pokedex-back species-page-back"
                  data-testid="species-page-back"
                  onClick={onBack}
                >
                  <IconArrowLeft size={18} stroke={1.5} aria-hidden focusable="false" />
                  All species
                </button>
                {/* The neighbours in the selected generation's dex order, so a reader can walk the dex without going back to the grid. */}
                <div className="species-page-step" data-layout="species-step">
                  <StepButton dir="prev" id={neighbours.prev} onStep={(id) => onStepSpecies?.(id, tab)} />
                  <StepButton dir="next" id={neighbours.next} onStep={(id) => onStepSpecies?.(id, tab)} />
                </div>
              </div>
              <SpeciesHero species={species} variety={variety} />
            </div>

            <div className="species-page-right" data-layout="species-right">
              <SpeciesBanner species={species} variety={variety} generation={generation} />

              <div className="species-page-subnav" data-testid="species-page-subnav">
                <Tabs tabs={[...TABS]} active={tab} onSelect={(t) => setTab(t as SpeciesTab)} />
              </div>

              <div
                className="species-page-panel"
                data-testid={`species-page-panel-${tab.toLowerCase()}`}
                data-tab={tab}
                role="tabpanel"
              >
                {/*
                ONE TAB MOUNTED AT A TIME, not all four hidden with CSS. Learnset and
                Description each own an on-demand partition fetch, and mounting them
                on open would fire both requests for a visit that only wanted Info.
                The trade-off is that switching away and back re-runs the load -- the
                loader caches per partition, so that is a cache read, not a refetch.
              */}
                {variety && tab === 'Info' && (
                  <SpeciesInfoTab
                    species={species}
                    variety={variety}
                    generation={generation}
                    versionGroup={versionGroup}
                    onSelectEggGroup={onSelectEggGroup}
                  />
                )}
                {variety && tab === 'Evolution' && (
                  <SpeciesEvolutionTab
                    species={species}
                    generation={generation}
                    /* Keeps this tab open, so the chart stays in view as the reader walks it. */
                    onSelectSpecies={onStepSpecies ? (id) => onStepSpecies(id, tab) : onSelectSpecies}
                  />
                )}
                {variety && tab === 'Learnset' && (
                  <SpeciesLearnsetTab
                    species={species}
                    variety={variety}
                    scope={gameScope}
                    onSelectMove={onSelectMove}
                  />
                )}
                {variety && tab === 'Description' && <SpeciesDescriptionTab species={species} />}
                {variety && tab === 'Sprites' && (
                  <SpeciesSpritesTab species={species} variety={variety} />
                )}
                {!variety && (
                  <p className="subtitle" data-testid="species-page-no-variety">
                    No default form for this species.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </ScrollArea>
    </div>
  )
}
