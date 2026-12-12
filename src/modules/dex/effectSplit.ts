import type { MoveTable } from './moveTables'

/** Letters and digits only: "0– 1" and "0–1", or a flattened separator, compare equal. */
const squash = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '')

export type Piece = { prose: string } | { table: MoveTable }

/**
 * Cuts the effect into prose and tables. A table is found by its header and its
 * last row; the flattened text between them must match the written-out rows, or
 * the whole effect is returned as one prose piece (a data refresh never shows a
 * wrong table).
 */
export function splitEffect(text: string, tables: MoveTable[]): Piece[] | null {
  const pieces: Piece[] = []
  let at = 0
  for (const table of tables) {
    const start = text.indexOf(table.head.join(' | '), at)
    const last = table.rows[table.rows.length - 1].join(' | ')
    const lastAt = start < 0 ? -1 : text.indexOf(last, start)
    if (start < 0 || lastAt < 0) return null
    const end = lastAt + last.length
    const flat = [table.head, ...table.rows].map((r) => r.join('')).join('')
    if (squash(text.slice(start, end)) !== squash(flat)) return null
    const before = text.slice(at, start).trim()
    if (before) pieces.push({ prose: before })
    pieces.push({ table })
    at = end
  }
  const after = text.slice(at).trim()
  if (after) pieces.push({ prose: after })
  return pieces
}
