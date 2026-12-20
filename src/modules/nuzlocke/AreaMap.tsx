import { EMERALD_POINTS, MAP_IMAGE } from './mapLayout'
import type { AreaDef } from './areas'

/** Where a town's name sits against its dot (default: above). */
const LABEL_SIDE: Record<string, 't' | 'b' | 'l' | 'r'> = {
  'rustboro-city': 'r',
  'oldale-town': 'r',
  'littleroot-town': 'l',
  'petalburg-city': 't',
  'verdanturf-town': 'b',
  'dewford-town': 't',
  'slateport-city': 'r',
  'mauville-city': 't',
  'fortree-city': 't',
  'sootopolis-city': 'r',
  'ever-grande-city': 'l',
  'pacifidlog-town': 't',
  'lilycove-city': 't',
  'mossdeep-city': 't',
}

export type MapState = 'open' | 'waiting' | 'done' | 'noWild'

/** The in-game Hoenn map with a dot per area on top (Emerald only; points are image pixels). */
export function AreaMap({ areas, states, onPick }: { areas: AreaDef[]; states: Map<string, MapState>; onPick: (id: string) => void }) {
  const placed = areas.filter((a) => EMERALD_POINTS[a.id])
  return (
    <div className="nz-map" data-layout="map" data-testid="area-map">
      <svg viewBox={`0 0 ${MAP_IMAGE.w} ${MAP_IMAGE.h}`} role="group" aria-label="Map of the areas">
        <image href={`${import.meta.env.BASE_URL}${MAP_IMAGE.src}`} width={MAP_IMAGE.w} height={MAP_IMAGE.h} />
        {placed.map((a) => {
          const [x, y] = EMERALD_POINTS[a.id]
          const town = a.kind === 'town'
          return (
            <g key={a.id} className={`pt ${states.get(a.id) ?? 'noWild'} ${town ? 'town' : 'plain'}`} onClick={() => onPick(a.id)} data-area={a.id} data-testid="map-node" role="button" aria-label={a.name}>
              <circle className="hit" cx={x} cy={y} r={6} />
              <circle className="dot" cx={x} cy={y} r={town ? 3.2 : 2} />
              {town ? (() => {
                const side = LABEL_SIDE[a.id] ?? 't'
                const lx = side === 'r' ? x + 5 : side === 'l' ? x - 5 : x
                const ly = side === 't' ? y - 7 : side === 'b' ? y + 12 : y + 2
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
      <p className="small muted">Filled: open now. Ring: waiting on an unlock. Grey: done. Tap a dot to open the area. Map: in-game Hoenn map via Bulbapedia / Bulbagarden Archives (game screenshot, fair use).</p>
    </div>
  )
}
