import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { evolutionThumbUrl, getItem, getSpecies } from '../../data'
import type { EvolutionDetail, EvolutionNode, Species } from '../../data'
import {
  A,
  COND_ICON,
  DEFAULT_LABEL,
  ITEM_ICON,
  RADIAL_FROM,
  layoutEvolution,
  type LabelSize,
} from './evoLayout'
import { EVO_GENDER_MALE, evoGenderIconUrl, evoGenderLabel } from './evoGenderIcon'
import {
  evoConditionIconKey,
  evoConditionIconUrl,
  isIndistinguishableFork,
} from './evoConditionIcons'
import { describeEvolution, relativeStatClause } from './evoDescribe'
import { triggerKind } from './evolutionTriggers'

/**
 * The evolution chart: artwork joined by straight lines, each with its condition
 * label (item and condition icons, level, clauses) sitting on it (owner,
 * 2026-12-28). No cards, names, dex numbers or arrowheads.
 *
 * GEOMETRY IS COMPUTED, NOT CSS'D. layoutEvolution walks the chain and returns
 * absolute positions in raw units, drawn as percentages inside one aspect-ratio box,
 * so the chart is one drawing at whatever size the column gives it. Labels are HTML
 * over the drawing, so they stay horizontal whatever the line's angle.
 *
 * ARTWORK IS STILL A BUTTON, because it still navigates -- clicking a stage opens
 * that species. It just does not LOOK like a control. The accessible name comes from
 * the image alt plus a hidden dex number.
 */

const RARE_CANDY_ITEM_ID = 50
const SOOTHE_BELL_ITEM_ID = 195

interface CondIcon {
  src: string
  /** Spoken form, for the hidden label. Never rendered as alt -- see below. */
  label: string
  /** 'item' sprites draw at ITEM_ICON, painted condition icons at COND_ICON. */
  size: number
  iconKey: string
}

function itemIcon(id: number | null | undefined, size: number): CondIcon | null {
  const item = getItem(id ?? -1)
  if (!item?.sprite) return null
  return { src: item.sprite, label: item.display_name, size, iconKey: `item-${item.name}` }
}

/**
 * The icon row and short label for one requirement, in the reference's own
 * vocabulary.
 *
 * THE REFERENCE USES REAL ITEM SPRITES FOR THE MECHANIC ITSELF, which is the part
 * a generic "trigger glyph" cannot express. image-rare-candy appears on every
 * level-up step in every frame; image-soothe-bell appears on Espeon's and
 * Umbreon's; image-evo-stone is the actual stone. So level-up leads with the Rare
 * Candy sprite and use-item leads with the item's own sprite, and the painted
 * condition icons (sun, moon, trade, dice, the three rocks, beauty, Remoraid,
 * the two genders) follow it joined by "+", exactly as icon-add does in the
 * frames.
 *
 * The Tabler trigger glyphs are gone from the chart for the same reason the text
 * captions are: nothing in the reference draws one. triggerKind is still called,
 * for the data attribute the suites read.
 */
function conditionParts(detail: EvolutionDetail): {
  icons: CondIcon[]
  /** The level, in the tabular face -- it is a number. */
  level: string | null
  /** Everything else, one per line, in the body face. */
  clauses: string[]
} {
  const icons: CondIcon[] = []
  const clauses: string[] = []

  if (detail.trigger === 'use-item') {
    const stone = itemIcon(detail.item_id, ITEM_ICON)
    if (stone) icons.push(stone)
  } else if (detail.trigger === 'trade') {
    icons.push({
      src: evoConditionIconUrl('trade'),
      label: 'By trading',
      size: ITEM_ICON,
      iconKey: 'trade',
    })
    const held = itemIcon(detail.held_item_id, COND_ICON)
    if (held) icons.push(held)
  } else if (detail.trigger === 'shed') {
    // The 2-stage-ghost frame draws this as a "+" and a wide text run beside the
    // second child, with no icon of its own. Kept as the label.
    clauses.push('Empty slot')
  } else {
    const candy = itemIcon(RARE_CANDY_ITEM_ID, ITEM_ICON)
    if (candy) icons.push({ ...candy, label: 'Level up', iconKey: 'item-rare-candy' })
    if (detail.trigger !== 'level-up' && detail.trigger) clauses.push(detail.trigger)
  }

  // Gender first among the conditions, matching evoConditionIconKey's contract:
  // it is the distinguishing field on every detail that sets it.
  const genderUrl = evoGenderIconUrl(detail.gender)
  const genderText = evoGenderLabel(detail.gender)
  if (genderUrl && genderText) {
    icons.push({
      src: genderUrl,
      label: genderText,
      size: COND_ICON,
      iconKey: detail.gender === EVO_GENDER_MALE ? 'gender-male' : 'gender-female',
    })
  }

  const key = evoConditionIconKey(detail)
  // Trade already contributed its own icon above; adding it again would double it.
  if (key && !(key === 'trade' && detail.trigger === 'trade')) {
    icons.push({
      src: evoConditionIconUrl(key),
      label: key.replace(/-/g, ' '),
      size: COND_ICON,
      iconKey: key,
    })
  }

  // Friendship has no painted icon of its own; the frames use the Soothe Bell.
  if (detail.min_happiness != null || detail.min_affection != null) {
    const bell = itemIcon(SOOTHE_BELL_ITEM_ID, COND_ICON)
    if (bell) icons.push({ ...bell, label: 'High friendship', iconKey: 'item-soothe-bell' })
  }

  if (detail.trigger === 'level-up' && detail.held_item_id != null) {
    const held = itemIcon(detail.held_item_id, COND_ICON)
    if (held) icons.push(held)
  }

  if (detail.relative_physical_stats != null) {
    clauses.push(relativeStatClause(detail.relative_physical_stats))
  }

  /*
    ONE LINE PER CLAUSE, not one joined string. The frames give each fragment its
    own text node -- the 3-branch frame has a 90-wide "Lv.20" AND a separate
    164-wide "Atk > Def" per branch -- and joining them produced a single run wide
    enough to cross Tyrogue's artwork and both its neighbours' labels.
  */
  return {
    icons,
    level: detail.min_level != null ? `Lv.${detail.min_level}` : null,
    clauses,
  }
}

/** Icons on one row of a label. On a circle the labels are tighter, so two. */
const ICONS_PER_ROW = 3
const ICONS_PER_ROW_RADIAL = 2

function rowsOf<T>(items: T[], perRow: number): T[][] {
  if (items.length <= perRow) return [items]
  return [items.slice(0, perRow), ...rowsOf(items.slice(perRow), perRow)]
}

function thumbFor(species: Species | undefined, shiny: boolean): string | null {
  const variety = species?.varieties.find((v) => v.is_default) ?? species?.varieties[0]
  return variety ? evolutionThumbUrl(variety, shiny) : null
}

export function EvolutionTree({
  chain,
  currentId,
  shiny = false,
  onSelect,
}: {
  chain: EvolutionNode
  currentId: number
  shiny?: boolean
  onSelect?: (id: number) => void
}) {
  const branchCount = chain.evolves_to.length

  if (branchCount === 0) {
    // The single-stage frame (139:1170) is one artwork in a square, nothing else.
    const species = getSpecies(chain.species_id)
    const thumb = thumbFor(species, shiny)
    return (
      <div
        className="evo-tree evo-tree-single"
        data-testid="evolution-tree"
        data-root-branches={0}
        data-shiny={shiny}
      >
        {thumb && (
          <img
            className="evo-art"
            src={thumb}
            alt={species?.display_name ?? `Species ${chain.species_id}`}
            data-testid={`evo-thumb-${chain.species_id}`}
            data-shiny={shiny}
            loading="lazy"
          />
        )}
        <p className="subtitle" data-testid="evo-none">
          This species does not evolve.
        </p>
      </div>
    )
  }

  return <EvolutionChart chain={chain} currentId={currentId} shiny={shiny} onSelect={onSelect} />
}

function EvolutionChart({
  chain,
  currentId,
  shiny,
  onSelect,
}: {
  chain: EvolutionNode
  currentId: number
  shiny: boolean
  onSelect?: (id: number) => void
}) {
  const branchCount = chain.evolves_to.length

  /*
    THE LABELS ARE MEASURED, and the layout spaces the artwork around them. Label type
    and icons are drawn in chart units, so a label's size in those units does not
    depend on the scale and one pass settles it. Before paint, so nothing jumps; again
    when a font arrives, because that changes the text's width.
  */
  const [sizes, setSizes] = useState<Record<number, LabelSize>>({})
  const { width, height, nodes, links } = useMemo(
    () => layoutEvolution(chain, (child) => sizes[child.species_id] ?? DEFAULT_LABEL),
    [chain, sizes],
  )
  const tree = useRef<HTMLDivElement>(null)
  const measure = useCallback(() => {
    const box = tree.current?.getBoundingClientRect()
    if (!tree.current || !box?.width) return
    const next: Record<number, LabelSize> = {}
    for (const el of tree.current.querySelectorAll<HTMLElement>('.evo-cond')) {
      const r = el.getBoundingClientRect()
      const unit = width / box.width
      next[Number(el.dataset.child)] = { w: r.width * unit, h: r.height * unit }
    }
    setSizes((prev) => {
      // Under one unit is rounding, and reacting to it could go on for ever.
      const same = Object.entries(next).every(([id, size]) => {
        const was = prev[Number(id)]
        return was && Math.abs(was.w - size.w) < 1 && Math.abs(was.h - size.h) < 1
      })
      return same ? prev : { ...prev, ...next }
    })
  }, [width])
  useLayoutEffect(measure)
  useEffect(() => {
    document.fonts.addEventListener('loadingdone', measure)
    return () => document.fonts.removeEventListener('loadingdone', measure)
  }, [measure])

  const pct = (v: number, base: number) => `${(v / base) * 100}%`
  const iconsPerRow = branchCount >= RADIAL_FROM ? ICONS_PER_ROW_RADIAL : ICONS_PER_ROW

  /*
    A RANDOM FORK IS STILL A PROPERTY OF THE BRANCH POINT, and still detected
    structurally rather than by species list -- see isIndistinguishableFork. It is
    drawn as the dice icon in the labels of the branch point's own lines: Wurmple's
    two each carry dice + rare candy.
  */
  const randomForks = new Set<number>()
  const walk = (node: EvolutionNode) => {
    if (isIndistinguishableFork(node.evolves_to.map((c) => c.evolution_details))) {
      for (const c of node.evolves_to) randomForks.add(c.species_id)
    }
    node.evolves_to.forEach(walk)
  }
  walk(chain)

  return (
    <div
      ref={tree}
      className="evo-tree"
      data-testid="evolution-tree"
      data-root-branches={branchCount}
      data-shiny={shiny}
      data-nodes={nodes.length}
      style={{ aspectRatio: `${width} / ${height}`, '--evo-w': width } as CSSProperties}
    >
      <svg
        className="evo-lines"
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden
        focusable="false"
      >
        {links.map((link) => (
          <g key={link.child.species_id} data-testid={`evo-link-${link.child.species_id}`}>
            {link.lines.map((line, i) => (
              <line
                key={i}
                className="evo-line"
                {...line}
                // A level line lands between pixels and would blur to two.
                shapeRendering={line.y1 === line.y2 ? 'crispEdges' : undefined}
              />
            ))}
          </g>
        ))}
      </svg>

      {links.map((link) => {
        const details = link.child.evolution_details
        const isRandom = randomForks.has(link.child.species_id)
        return (
          <div
            key={`c-${link.child.species_id}`}
            className="evo-cond"
            data-testid={`evo-cond-${link.child.species_id}`}
            data-child={link.child.species_id}
            style={{
              left: pct(link.cx, width),
              top: pct(link.cy, height),
              // Three or more requirements sit side by side in two rows: one tall
              // column would push the whole chart apart (Gen 9 Leafeon has six).
              gridTemplateColumns:
                details.length > 2 ? `repeat(${Math.ceil(details.length / 2)}, auto)` : undefined,
            }}
          >
            {details.length === 0 ? (
              <span className="evo-trigger" data-kind="unknown">
                <span className="evo-trigger-text">?</span>
              </span>
            ) : (
              details.map((detail, i) => {
                const { icons, level, clauses } = conditionParts(detail)
                const sentence = describeEvolution(detail)
                // The dice leads the first requirement's own icon row.
                const allIcons =
                  isRandom && i === 0
                    ? [
                        {
                          src: evoConditionIconUrl('random-split'),
                          label: 'Random outcome',
                          size: COND_ICON,
                          iconKey: 'random-split',
                        },
                        ...icons,
                      ]
                    : icons
                return (
                  <span
                    key={i}
                    className="evo-trigger"
                    data-kind={triggerKind(detail)}
                    data-testid={`evo-trigger-${link.child.species_id}-${i}`}
                    title={
                      (isRandom ? 'Random: nothing in the data decides which. ' : '') +
                      sentence +
                      (detail.version_group ? ` (${detail.version_group})` : '')
                    }
                  >
                    {rowsOf(allIcons, iconsPerRow).map((row, r, rows) => (
                      <span className="evo-trigger-row" key={r}>
                        {row.map((icon, k) => (
                          <span
                            className="evo-trigger-icon"
                            key={icon.iconKey + k}
                            data-testid={
                              icon.iconKey === 'random-split'
                                ? `evo-fork-random-${link.parent.species_id}`
                                : undefined
                            }
                          >
                            {r + k > 0 && (
                              <span className="evo-trigger-plus" aria-hidden>
                                +
                              </span>
                            )}
                            <img
                              src={icon.src}
                              alt=""
                              className="evo-painted-icon"
                              data-evo-icon={icon.iconKey}
                              style={{ '--evo-icon-size': icon.size } as CSSProperties}
                              loading="lazy"
                            />
                          </span>
                        ))}
                        {level && r === rows.length - 1 && (
                          <span className="evo-trigger-text">{level}</span>
                        )}
                      </span>
                    ))}
                    {clauses.map((clause) => (
                      <span className="evo-trigger-clause" key={clause}>
                        {clause}
                      </span>
                    ))}
                    {/* The version group is in the title and in the sentence
                        below, not on screen: on Eevee's chart they collided. */}
                    <span className="visually-hidden">{sentence}</span>
                  </span>
                )
              })
            )}
          </div>
        )
      })}

      {nodes.map((placed) => {
        const species = getSpecies(placed.node.species_id)
        const thumb = thumbFor(species, shiny)
        const isCurrent = placed.node.species_id === currentId
        const name = species?.display_name ?? `Species ${placed.node.species_id}`
        return (
          <button
            key={placed.node.species_id}
            type="button"
            className="evo-art-btn"
            data-testid={`evo-node-${placed.node.species_id}`}
            data-species-id={placed.node.species_id}
            data-current={isCurrent}
            aria-current={isCurrent}
            onClick={onSelect ? () => onSelect(placed.node.species_id) : undefined}
            disabled={!onSelect}
            style={{
              left: pct(placed.x, width),
              top: pct(placed.y, height),
              width: pct(A, width),
              height: pct(A, height),
            }}
          >
            {thumb ? (
              <img
                className="evo-art"
                src={thumb}
                alt={name}
                data-testid={`evo-thumb-${placed.node.species_id}`}
                data-shiny={shiny}
                loading="lazy"
              />
            ) : (
              <span className="evo-art-missing" aria-hidden>
                ?
              </span>
            )}
            {/* The reference draws no dex number or name. Neither is dropped from
                the accessibility tree with it. */}
            <span className="visually-hidden">
              {`#${String(placed.node.species_id).padStart(3, '0')} ${name}`}
            </span>
          </button>
        )
      })}
    </div>
  )
}
