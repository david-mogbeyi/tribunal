import type { Debate, DebateEvent, Side } from '../../shared/types'

export interface LiveSpeech {
  round: number
  text: string
}

/** What is being said right now, before it becomes part of the saved debate. */
export interface Live {
  speeches: Partial<Record<Side, LiveSpeech>>
  judging: boolean
}

export type LiveById = Record<string, Live>

export const NOTHING_LIVE: Live = { speeches: {}, judging: false }

export function updateLive(all: LiveById, event: DebateEvent): LiveById {
  if (event.type === 'updated') return { ...all, [event.debate.id]: settle(all[event.debate.id], event.debate) }

  const live = all[event.id] ?? NOTHING_LIVE
  if (event.type === 'turn') {
    const next =
      event.speaker === 'judge'
        ? { speeches: {}, judging: true }
        : { ...live, speeches: { ...live.speeches, [event.speaker]: { round: event.round, text: '' } } }
    return { ...all, [event.id]: next }
  }

  const speech = live.speeches[event.side]
  if (!speech) return all
  const grown = { ...speech, text: speech.text + event.text }
  return { ...all, [event.id]: { ...live, speeches: { ...live.speeches, [event.side]: grown } } }
}

/** Drops live speeches that have now been saved. */
function settle(live: Live = NOTHING_LIVE, debate: Debate): Live {
  if (debate.status !== 'running') return NOTHING_LIVE
  const speeches = { ...live.speeches }
  for (const entry of debate.entries) {
    if (entry.kind === 'speech' && speeches[entry.side]?.round === entry.round) delete speeches[entry.side]
  }
  return { speeches, judging: live.judging && !debate.verdict }
}
