import { Fragment, type ReactNode } from 'react'
import { splitEffect } from './effectSplit'
import { MOVE_TABLES, type MoveTable } from './moveTables'

const isNumeric = (cell: string) => /^[\d%.,\s–-]+$/.test(cell)

function EffectTable({ table }: { table: MoveTable }) {
  const numeric = table.head.map((_, c) => table.rows.every((r) => isNumeric(r[c])))
  return (
    <table className="effect-table" data-testid="effect-table">
      <thead>
        <tr>
          {table.head.map((h, c) => (
            <th key={c}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((r, i) => (
          <tr key={i}>
            {r.map((cell, c) => (
              <td key={c} className={numeric[c] ? 'num' : undefined}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** A move's effect text with its tables drawn as tables. Moves without one render as before. */
export function EffectText({ move, text }: { move: string; text: string }): ReactNode {
  const tables = MOVE_TABLES[move]
  const pieces = tables ? splitEffect(text, tables) : null
  if (!pieces) return text
  return (
    <>
      {pieces.map((p, i) => (
        <Fragment key={i}>{'table' in p ? <EffectTable table={p.table} /> : <span className="effect-prose">{p.prose}</span>}</Fragment>
      ))}
    </>
  )
}
