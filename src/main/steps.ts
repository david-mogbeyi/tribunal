import type { Debate, Side, Speech } from '../shared/types'

export type Step =
  | { kind: 'opening'; sides: Side[] }
  | { kind: 'rebuttal'; side: Side; round: number }
  | { kind: 'judge' }

const SIDES: Side[] = ['a', 'b']

/**
 * Works out what happens next from what has already been said. Keeping no other
 * state is what lets a stopped or failed debate pick up where it left off.
 */
export function nextStep(debate: Pick<Debate, 'entries' | 'rebuttalRounds' | 'verdict'>): Step | null {
  const speeches = debate.entries.filter((entry): entry is Speech => entry.kind === 'speech')
  const hasSpoken = (side: Side, round: number) =>
    speeches.some((speech) => speech.side === side && speech.round === round)

  const missingOpenings = SIDES.filter((side) => !hasSpoken(side, 1))
  if (missingOpenings.length > 0) return { kind: 'opening', sides: missingOpenings }

  for (let round = 2; round <= debate.rebuttalRounds + 1; round++) {
    // Swap who goes first each round, so neither side always gets the last word.
    const order: Side[] = round % 2 === 0 ? ['a', 'b'] : ['b', 'a']
    const side = order.find((candidate) => !hasSpoken(candidate, round))
    if (side) return { kind: 'rebuttal', side, round }
  }

  return debate.verdict ? null : { kind: 'judge' }
}
