/**
 * Geometry for the evolution chart, in raw units where one artwork box is 100.
 *
 * Each step is a straight line between two artworks with its condition label sitting
 * ON it, at the midpoint; the line stops on both sides of the label (owner,
 * 2026-12-28). So the label's size decides the spacing: the chart measures every
 * label (EvolutionTree.tsx) and this file finds the tightest spacing at which each
 * visible piece of line is at least LINE_MIN long and no label, line or artwork
 * touches another.
 *
 * Arrangement: a single step runs left to right, two or three branches fan to the
 * right, and four or more sit on a circle around the parent, the first straight up
 * and the rest evenly spaced (Eevee).
 */

import type { EvolutionNode } from '../../data'

/** One artwork box. Every other constant is expressed against it. */
export const A = 100

export const ITEM_ICON = 40
export const COND_ICON = 36

/** The shortest visible piece of line, on either side of a label. */
export const LINE_MIN = 24
/** Space between a line and the artwork, and between a line and its label. */
const ART_PAD = 6
const LABEL_PAD = 8
/** Space kept between a label and anything that is not its own line. */
const CLEAR = 8

/** Where the search for the spacing starts, and how it steps. */
const HGAP_MIN = 60
const VGAP_MIN = 30
const RADIAL_R_MIN = 230
const STEP = 4
const STEPS = 150
const VSTEPS = 30

/** The branch count at which a fan becomes a circle. */
export const RADIAL_FROM = 4

export interface LabelSize {
  w: number
  h: number
}

/** Used until a label has been measured: a Rare Candy and "Lv.16". */
export const DEFAULT_LABEL: LabelSize = { w: 100, h: 40 }

interface Segment {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface PlacedNode {
  node: EvolutionNode
  /** Top-left of the A x A artwork box. */
  x: number
  y: number
}

export interface PlacedLink {
  parent: EvolutionNode
  child: EvolutionNode
  /** The two visible pieces of the line: parent to label, label to child. */
  lines: [Segment, Segment]
  /** Centre of the label, which is the line's midpoint, and its size. */
  cx: number
  cy: number
  label: LabelSize
}

export interface EvoLayout {
  width: number
  height: number
  nodes: PlacedNode[]
  links: PlacedLink[]
}

interface Sub extends EvoLayout {
  /** Centre of this subtree's ROOT box, so a parent can aim at it. */
  rootCx: number
  rootCy: number
}

interface Rect {
  x0: number
  y0: number
  x1: number
  y1: number
}

type SizeOf = (child: EvolutionNode) => LabelSize

const artRect = (n: PlacedNode): Rect => ({ x0: n.x, y0: n.y, x1: n.x + A, y1: n.y + A })

const labelRect = (l: PlacedLink): Rect => ({
  x0: l.cx - l.label.w / 2,
  y0: l.cy - l.label.h / 2,
  x1: l.cx + l.label.w / 2,
  y1: l.cy + l.label.h / 2,
})

const rectsTouch = (a: Rect, b: Rect, pad: number) =>
  a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad

/** Does the segment enter the rect? Clips it against each side in turn. */
function lineTouches(s: Segment, r: Rect, pad: number): boolean {
  const dx = s.x2 - s.x1
  const dy = s.y2 - s.y1
  let from = 0
  let to = 1
  for (const [delta, room] of [
    [-dx, s.x1 - (r.x0 - pad)],
    [dx, r.x1 + pad - s.x1],
    [-dy, s.y1 - (r.y0 - pad)],
    [dy, r.y1 + pad - s.y1],
  ]) {
    if (delta === 0) {
      if (room < 0) return false
    } else if (delta < 0) from = Math.max(from, room / delta)
    else to = Math.min(to, room / delta)
  }
  return from < to
}

function shiftSegment(s: Segment, dx: number, dy: number): Segment {
  return { x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy }
}

function shift(sub: Sub, dx: number, dy: number): Sub {
  return {
    ...sub,
    rootCx: sub.rootCx + dx,
    rootCy: sub.rootCy + dy,
    nodes: sub.nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy })),
    links: sub.links.map((l) => ({
      ...l,
      cx: l.cx + dx,
      cy: l.cy + dy,
      lines: [shiftSegment(l.lines[0], dx, dy), shiftSegment(l.lines[1], dx, dy)],
    })),
  }
}

/** The line between two box centres, and how long each visible piece of it is. */
function connect(
  parent: EvolutionNode,
  child: EvolutionNode,
  label: LabelSize,
  px: number,
  py: number,
  qx: number,
  qy: number,
): { link: PlacedLink; visible: number } {
  const span = Math.hypot(qx - px, qy - py) || 1
  const ux = (qx - px) / span
  const uy = (qy - py) / span
  /** How far along the line a centred w x h box reaches. */
  const reach = (w: number, h: number) =>
    Math.min(ux ? w / 2 / Math.abs(ux) : Infinity, uy ? h / 2 / Math.abs(uy) : Infinity)
  const start = reach(A, A) + ART_PAD
  // Nothing drawn (an item with no sprite in the bundle): no gap in the line.
  const gap = label.w > 0 ? reach(label.w, label.h) + LABEL_PAD : 0
  const stop = span / 2 - gap
  const piece = (from: number, to: number): Segment => ({
    x1: px + ux * from,
    y1: py + uy * from,
    x2: px + ux * to,
    y2: py + uy * to,
  })
  return {
    link: {
      parent,
      child,
      label,
      cx: (px + qx) / 2,
      cy: (py + qy) / 2,
      lines: [piece(start, stop), piece(span - stop, span - start)],
    },
    visible: stop - start,
  }
}

/** Join a parent box to its placed subtrees; `ok` when nothing is short or touching. */
function assemble(node: EvolutionNode, x: number, y: number, subs: Sub[], sizeOf: SizeOf) {
  const parent: PlacedNode = { node, x, y }
  const rootCx = x + A / 2
  const rootCy = y + A / 2
  const own = subs.map((sub, i) =>
    connect(
      node,
      node.evolves_to[i],
      sizeOf(node.evolves_to[i]),
      rootCx,
      rootCy,
      sub.rootCx,
      sub.rootCy,
    ),
  )
  const nodes = [parent, ...subs.flatMap((s) => s.nodes)]
  const links = [...subs.flatMap((s) => s.links), ...own.map((o) => o.link)]
  const arts = nodes.map(artRect)

  const ok =
    own.every((o) => o.visible >= LINE_MIN) &&
    // The artworks of two branches, for a circle: a fan stacks them clear already.
    arts.every((a, i) => arts.every((b, k) => k <= i || !rectsTouch(a, b, 0))) &&
    links.every((l, i) => {
      const box = labelRect(l)
      return (
        arts.every((a) => !rectsTouch(box, a, CLEAR) && l.lines.every((s) => !lineTouches(s, a, 0))) &&
        links.every(
          (m, k) =>
            k === i ||
            (!rectsTouch(box, labelRect(m), CLEAR) &&
              m.lines.every((s) => !lineTouches(s, box, CLEAR))),
        )
      )
    })

  // A label can be taller than the artworks beside it, so it counts in the bounds.
  const rects = [...arts, ...links.map(labelRect)]
  const x0 = Math.min(...rects.map((r) => r.x0))
  const y0 = Math.min(...rects.map((r) => r.y0))
  const sub: Sub = {
    width: Math.max(...rects.map((r) => r.x1)) - x0,
    height: Math.max(...rects.map((r) => r.y1)) - y0,
    rootCx,
    rootCy,
    nodes,
    links,
  }
  return { ok, sub: shift(sub, -x0, -y0) }
}

/** Children stacked to the right, the parent centred between the first and last. */
function placeFan(node: EvolutionNode, subs: Sub[], hgap: number, vgap: number, sizeOf: SizeOf) {
  let y = 0
  const placed = subs.map((sub) => {
    // Level with the child's own artwork: a tall label must not push it sideways.
    const at = shift(sub, A + hgap - (sub.rootCx - A / 2), y)
    y += sub.height + vgap
    return at
  })
  const mid = (placed[0].rootCy + placed[placed.length - 1].rootCy) / 2
  return assemble(node, 0, mid - A / 2, placed, sizeOf)
}

function layoutFan(node: EvolutionNode, subs: Sub[], sizeOf: SizeOf): Sub {
  let best: { sub: Sub; cost: number } | null = null
  // One child has nothing to space out vertically.
  const rows = subs.length === 1 ? 1 : VSTEPS
  for (let v = 0; v < rows; v++) {
    for (let h = 0; h < STEPS; h++) {
      const hgap = HGAP_MIN + h * STEP
      const { ok, sub } = placeFan(node, subs, hgap, VGAP_MIN + v * STEP, sizeOf)
      if (!ok) continue
      // Width sets the scale the chart is drawn at, so it costs more than height.
      const cost = sub.width + sub.height / 4
      if (!best || cost < best.cost) best = { sub, cost }
      break
    }
  }
  return best?.sub ?? placeFan(node, subs, HGAP_MIN + STEPS * STEP, VGAP_MIN, sizeOf).sub
}

/**
 * Children on a circle at `-90 + k * 360 / n`. They are laid out as subtrees rather
 * than assumed to be leaves, or a branch that evolves again would be drawn wrong.
 */
function layoutRadial(node: EvolutionNode, subs: Sub[], sizeOf: SizeOf): Sub {
  const place = (radius: number) =>
    assemble(
      node,
      -A / 2,
      -A / 2,
      subs.map((sub, i) => {
        const rad = ((-90 + (i * 360) / subs.length) * Math.PI) / 180
        return shift(
          sub,
          Math.cos(rad) * radius - sub.rootCx,
          Math.sin(rad) * radius - sub.rootCy,
        )
      }),
      sizeOf,
    )
  for (let i = 0; i < STEPS; i++) {
    const { ok, sub } = place(RADIAL_R_MIN + i * STEP)
    if (ok) return sub
  }
  return place(RADIAL_R_MIN + STEPS * STEP).sub
}

function layoutSub(node: EvolutionNode, sizeOf: SizeOf): Sub {
  const subs = node.evolves_to.map((child) => layoutSub(child, sizeOf))
  if (subs.length === 0) {
    return {
      width: A,
      height: A,
      rootCx: A / 2,
      rootCy: A / 2,
      nodes: [{ node, x: 0, y: 0 }],
      links: [],
    }
  }
  return subs.length >= RADIAL_FROM
    ? layoutRadial(node, subs, sizeOf)
    : layoutFan(node, subs, sizeOf)
}

export function layoutEvolution(chain: EvolutionNode, sizeOf: SizeOf): EvoLayout {
  const { width, height, nodes, links } = layoutSub(chain, sizeOf)
  return { width, height, nodes, links }
}
