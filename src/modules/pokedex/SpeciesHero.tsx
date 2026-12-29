import { getRegionForSpecies } from '../../data'
import type { Species, Variety } from '../../data'

/**
 * The species page's pinned left column: a bare 520 x 720 box, no card and no surface,
 * with every piece at the prototype's own position (see "the pinned column" in
 * pokedex.css). Order down the column: the dex number behind the artwork, the
 * katakana, then the Latin name and its romanisation side by side on one row.
 *
 * WHY THIS IS NOT HeroDetailCard. That component is the design system's hero card and
 * stays as it is for the DS reference page. This is a different composition, and the
 * genus is not in it: the banner carries that.
 */
export function SpeciesHero({
  species,
  variety,
}: {
  species: Species
  variety: Variety | undefined
}) {
  const region = getRegionForSpecies(species.id)
  const artworkUrl = variety?.sprites.official_artwork ?? null

  return (
    <div className="species-hero" data-testid="species-hero" data-dex={species.id}>
      {/* Decorative: the banner prints the number as a readout. */}
      <span
        className="species-hero-ghost"
        data-testid="species-hero-ghost"
        data-digits={String(species.id).length}
        aria-hidden
      >
        {String(species.id).padStart(3, '0')}
      </span>

      {artworkUrl && (
        <img
          className="species-hero-art"
          data-testid="species-hero-art"
          src={artworkUrl}
          alt={species.display_name}
        />
      )}

      <span className="species-hero-region" data-testid="species-hero-region">
        {region ? `Region: ${region}` : 'Region: —'}
      </span>

      {species.name_ja && (
        <span
          className="species-hero-kana"
          data-testid="species-page-kana"
          lang="ja"
          /* Pale and decorative: the banner names the species. */
          aria-hidden
        >
          {species.name_ja}
        </span>
      )}

      <p className="species-hero-names">
        {/*
          data-ds="hero-name" is kept on this element deliberately. It is the hook
          verify-search reads to confirm the global search opened the right
          species, and that assertion is about the page naming the species, not
          about which component draws it.
        */}
        <span className="species-hero-name" data-ds="hero-name" data-testid="species-hero-name">
          {species.display_name}
        </span>
        {species.name_ja_romanized && (
          <span className="species-hero-roma" data-testid="species-page-romaji">
            {species.name_ja_romanized}
          </span>
        )}
      </p>
    </div>
  )
}
