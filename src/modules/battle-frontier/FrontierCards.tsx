import { useState, type ReactNode } from 'react'
import type { StatSpread } from '../../data/trainers'
import { FrontierMemberCardV2, type FrontierMon } from '../team-builder/ui/FrontierMemberCardV2'
import '../team-builder/teamBuilder.css'
import { itemName, moveNames } from './names'
import { Evs, Kv, SpeciesLink } from './parts'
import { facilityImage, imageCredit } from './reference/facilityImages'

/**
 * Every team on the Frontier tab, drawn as Team Library cards (127px,
 * `--tb-compact-card`), plus the strip that spells out the selected card's item,
 * moves and EVs: the card itself shows only artwork, name, types and
 * "Nature · Ability".
 *
 * THE HOST IS THE TEAM LIBRARY'S OWN: `.tb` declares the card's scale and
 * `.tb-team-members` makes each card a 127px flex item (teamBuilder.css, signed
 * off). `.bf-cards` only lets a long row wrap, which the Library's six never do.
 */

export interface CardMon extends FrontierMon {
  /** A stable key within the row. */
  key?: string
  /** Extra lines for the detail strip (a set's index, "Open Level only"). */
  extra?: [string, ReactNode][]
}

export function TeamCards({
  team,
  generation,
  label,
  iv,
  testId,
}: {
  team: CardMon[]
  generation: number
  label?: ReactNode
  /** One IV for every stat (Brains); absent hides the row. */
  iv?: number
  testId?: string
}) {
  const [picked, setPicked] = useState(0)
  const selected = Math.min(picked, Math.max(team.length - 1, 0))
  const m = team[selected]
  return (
    <div className="bf-team-block" data-layout="team-cards" data-testid={testId}>
      {label && <p className="bf-sec">{label}</p>}
      <div className="tb bf-cards">
        <div className="tb-team-members" data-layout="team-cards-row">
          {team.map((mon, i) => (
            <FrontierMemberCardV2
              key={mon.key ?? i}
              id={mon.key ?? String(i)}
              mon={mon}
              generation={generation}
              selected={i === selected}
              onSelect={() => setPicked(i)}
            />
          ))}
        </div>
      </div>
      {m && <MemberDetail mon={m} generation={generation} iv={iv} />}
    </div>
  )
}

function MemberDetail({ mon, generation, iv }: { mon: CardMon; generation: number; iv?: number }) {
  const rows: [string, ReactNode][] = [
    ['Pokémon', <SpeciesLink id={mon.species_id} generation={generation} />],
    ['Item', itemName(mon.item_id)],
    ['Moves', moveNames(mon.moves)],
    ['EVs', <Evs evs={mon.evs as StatSpread | null | undefined} />],
    ...(iv != null ? [['IVs', `${iv} in every stat`] as [string, ReactNode]] : []),
    ...(mon.extra ?? []),
  ]
  return <Kv rows={rows} layout="member-detail" />
}

/** A facility's image and its credit line; nothing when the facility has none. */
export function FacilityArt({ game, facility, size }: { game: string; facility: string; size: 'index' | 'infobox' }) {
  const image = facilityImage(game, facility)
  if (!image) return null
  return (
    <figure className={`bf-art bf-art-${size}`} data-layout="facility-image" data-testid={`facility-image-${facility}`}>
      <img src={image.url} alt={image.alt} width={image.width} height={image.height} />
      {size === 'infobox' && <figcaption className="bf-credit">{imageCredit(image)}</figcaption>}
    </figure>
  )
}
