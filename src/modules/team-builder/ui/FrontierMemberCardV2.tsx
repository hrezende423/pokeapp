/**
 * The Team Library card for a Pokémon that is not a Build: a Frontier Brain's,
 * a Trainer Hill or Trainer Tower trainer's, or one Battle Frontier set.
 *
 * A NEW VERSION BESIDE MemberCard, NOT A CHANGE TO IT (the card is signed off,
 * team-builder/CLAUDE.md). It draws `MemberCard variant="compact"` itself,
 * unchanged, from a Build made up on the spot, so the Frontier tab shows the
 * same 127px card the Team Library does (`--tb-compact-card`, sized by the
 * `.tb-team-members` host the caller puts it in). What it adds is the adapter
 * and a selected state: the selected card is the one whose item, moves and EVs
 * the caller spells out below the row.
 *
 * ERA: the Build is stamped with the facility's generation, so the card's own
 * era gates (natures and abilities from Gen 3, the held item from Gen 2) apply
 * as they do on any team. The ability is the slot's, resolved as of that
 * generation; a Frontier set carries no slot, so its card shows the nature alone.
 */

import { frontierBuild, type FrontierMon } from './frontierBuild'
import { MemberCard } from './MemberCard'

export type { FrontierMon } from './frontierBuild'

export function FrontierMemberCardV2({
  mon,
  generation,
  id,
  selected = false,
  onSelect,
}: {
  mon: FrontierMon
  generation: number
  /** Unique within the row: the Build id and the test id's suffix. */
  id: string
  selected?: boolean
  /** Click on the card: select it. Absent renders the inert card. */
  onSelect?: () => void
}) {
  const build = frontierBuild(mon, generation, id)
  if (!build) return null
  /* The selected state rides on the test id: MemberCard has no attribute for it,
     and wrapping the card would make the wrapper, not the card, the 127px flex item. */
  return (
    <MemberCard
      build={build}
      variant="compact"
      onOpen={onSelect}
      testId={selected ? 'frontier-member-selected' : `frontier-member-${id}`}
    />
  )
}
