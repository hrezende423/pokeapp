import { EMERALD_POINTS, MAP_SIZE } from './mapLayout'
import type { AreaDef } from './areas'

/** Where a town's name sits against its dot (default: above). */
const LABEL_SIDE: Record<string, 't' | 'b' | 'l' | 'r'> = {
  'rustboro-city': 'b',
  'oldale-town': 'r',
  'littleroot-town': 'r',
  'petalburg-city': 'b',
  'dewford-town': 'b',
  'slateport-city': 'r',
  'mauville-city': 'r',
  'fortree-city': 't',
  'sootopolis-city': 'r',
  'ever-grande-city': 'l',
  'pacifidlog-town': 'b',
  'lilycove-city': 'r',
  'mossdeep-city': 't',
}

export type MapState = 'open' | 'waiting' | 'done' | 'noWild'

/** Schematic map of one game's areas: a dot per area, the journey as a hairline in game order. */
export function AreaMap({ areas, states, onPick }: { areas: AreaDef[]; states: Map<string, MapState>; onPick: (id: string) => void }) {
  const placed = areas.filter((a) => EMERALD_POINTS[a.id])
  return (
    <div className="nz-map" data-layout="map" data-testid="area-map">
      <svg viewBox={`0 0 ${MAP_SIZE.w} ${MAP_SIZE.h}`} role="group" aria-label="Schematic map of the areas, not to scale">
        {placed.map((a) => {
          const [x, y] = EMERALD_POINTS[a.id]
          const town = a.kind === 'town'
          return (
            <g key={a.id} className={`pt ${states.get(a.id) ?? 'noWild'} ${town ? 'town' : 'plain'}`} onClick={() => onPick(a.id)} data-area={a.id} data-testid="map-node" role="button" aria-label={a.name}>
              <circle className="hit" cx={x} cy={y} r={0.95} />
              <circle className="dot" cx={x} cy={y} r={town ? 0.5 : 0.3} />
              {town ? (() => {
                const side = LABEL_SIDE[a.id] ?? 't'
                const lx = side === 'r' ? x + 0.8 : side === 'l' ? x - 0.8 : x
                const ly = side === 't' ? y - 0.8 : side === 'b' ? y + 1.5 : y + 0.3
                const anchor = side === 'r' ? 'start' : side === 'l' ? 'end' : 'middle'
                return (
                  <text x={lx} y={ly} textAnchor={anchor}>
                    {a.name.replace(/ (City|Town)$/, '')}
                  </text>
                )
              })() : null}
              <title>{a.name}</title>
            </g>
          )
        })}
      </svg>
      <p className="small muted">Schematic, not to scale. Filled: open now. Ring: waiting on an unlock. Grey: done. Tap a dot to open the area.</p>
    </div>
  )
}
