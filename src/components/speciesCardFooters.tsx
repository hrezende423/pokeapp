import type { ReactNode } from 'react'
import { genderRatio, resolveAbilitiesForGeneration } from '../data'
import type { Species } from '../data'
import { withGenderSigns } from './genderSigns'

/**
 * The species card's bottom lines, as a type plus the implementations.
 *
 * Its own module rather than living beside the card: a file that exports both
 * components and plain functions breaks fast refresh, which is what
 * react-refresh/only-export-components is protecting. The Breeding dex's
 * egg-group variant lives with that dex, since it needs that dex's navigation.
 *
 * The card is shared by five grids. Abilities alone is the default, and the
 * Pokedex grid's; only the Breeding dex adds a line, so only it passes a footer.
 */

/** Renders the card's bottom line(s). Return null to leave it off entirely. */
export type SpeciesCardFooter = (species: Species, generation: number) => ReactNode

/** The default form is what a card shows; alternate forms live in the detail view. */
function defaultVariety(species: Species) {
  return species.varieties.find((v) => v.is_default) ?? species.varieties[0]
}

/**
 * Non-hidden abilities, middot-separated.
 *
 * Read off the Figma reference, where Quagsire shows "Damp · Water Absorb" but
 * not Unaware. Empty for Gens 1-2, which had no abilities; the line is simply
 * absent then, and because the text block is positioned as a whole it cannot
 * move the lines above it.
 */
export const abilitiesFooter: SpeciesCardFooter = (species, generation) => {
  const abilities = resolveAbilitiesForGeneration(defaultVariety(species), generation)
    .filter((a) => !a.is_hidden)
    .map((a) => a.ability.display_name)
  if (abilities.length === 0) return null
  return (
    <span className="species-card-ability" data-testid={`species-card-ability-${species.id}`}>
      {abilities.join(' · ')}
    </span>
  )
}

/**
 * The gender split, for the Breeding dex's cards.
 *
 * Breeding is the one context where it is the fact you came for, which is why it
 * is here and not on every card. `genderRatio` is the same helper the species
 * page's bar and the Pokedex list view's column use -- three readouts, one
 * derivation, so they cannot disagree about Nidoran.
 */
export function genderFooterLine(species: Species): ReactNode {
  const ratio = genderRatio(species.gender_rate)
  const label = !ratio
    ? 'Genderless'
    : ratio.female === 0
      ? '100% ♂'
      : ratio.female === 100
        ? '100% ♀'
        : `${100 - ratio.female}% ♂ · ${ratio.female}% ♀`
  return (
    <span className="species-card-stats" data-testid={`species-card-gender-${species.id}`}>
      {withGenderSigns(label)}
    </span>
  )
}
