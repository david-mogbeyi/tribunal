import type { Entry, Side } from '../../shared/types'
import type { Live } from './live'

export interface Cell {
  text: string
  live: boolean
  cutShort: boolean
}

export type Row =
  | { kind: 'round'; round: number; first: Side; cells: Partial<Record<Side, Cell>> }
  | { kind: 'note'; text: string }

/**
 * Lays speeches out so each round sits side by side. A note starts a new row,
 * so it always appears at the moment it was heard.
 */
export function toRows(entries: Entry[], live: Live): Row[] {
  const rows: Row[] = []

  const place = (side: Side, round: number, cell: Cell) => {
    const last = rows.at(-1)
    if (last?.kind === 'round' && last.round === round && !last.cells[side]) last.cells[side] = cell
    else rows.push({ kind: 'round', round, first: side, cells: { [side]: cell } })
  }

  for (const entry of entries) {
    if (entry.kind === 'note') rows.push({ kind: 'note', text: entry.text })
    else place(entry.side, entry.round, { text: entry.text, live: false, cutShort: entry.cutShort ?? false })
  }
  for (const side of ['a', 'b'] as const) {
    const speech = live.speeches[side]
    if (speech) place(side, speech.round, { text: speech.text, live: true, cutShort: false })
  }
  return rows
}
