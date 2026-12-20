import { IconPokeball } from '@tabler/icons-react'
import { FrontierMemberCardV2 } from '../../team-builder/ui/FrontierMemberCardV2'
import { FRONTIER_GENERATION } from '../data'
import '../../team-builder/teamBuilder.css'

/**
 * The card above a species picker while "Show artwork" is ticked (artwork.ts):
 * the Brain pages' Team Library card, 127px, drawn by FrontierMemberCardV2 from
 * the species alone. A pick has no item, nature or ability, so the card shows
 * the dex number, the artwork, the name and the types, nothing else.
 *
 * NOTHING PICKED, OR NOT SEEN, IS THE BLANK SILHOUETTE: the same card frame,
 * a muted Poké Ball where the artwork goes, no name or types (owner, approved
 * mockup frontier-tracker-artwork.html).
 */
export function SpeciesArt({ speciesId, testId }: { speciesId: number | null; testId: string }) {
  return (
    <div
      className="tb bf-art-card"
      data-layout="species-art"
      data-testid={testId}
      data-species-id={speciesId ?? 'none'}
    >
      <div className="tb-team-members">
        {speciesId != null ? (
          <FrontierMemberCardV2
            mon={{ species_id: speciesId, moves: [], item_id: null }}
            generation={FRONTIER_GENERATION}
            id={testId}
          />
        ) : (
          <div className="tb-card tb-card-compact bf-art-blank" data-tb="member-card">
            <span className="tb-card-open" data-inert="true">
              <span className="tb-card-art">
                <span className="tb-card-frame">
                  <IconPokeball size={48} stroke={1.5} aria-hidden />
                </span>
              </span>
              {/* The filled card's own lines, empty, so a blank is exactly as tall as a pick. */}
              <span className="tb-card-facts" aria-hidden>
                <span className="tb-card-headline">
                  <span className="tb-card-name">&nbsp;</span>
                </span>
                <span className="tb-card-types">
                  <span>
                    <span className="ds-type ds-type-sm" data-ds="type-label">
                      &nbsp;
                    </span>
                  </span>
                </span>
              </span>
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
