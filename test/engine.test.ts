import { describe, expect, it, vi } from 'vitest'
import { FriendlyError, type Voice } from '../src/main/claude'
import { DebateRun } from '../src/main/engine'
import { costOf } from '../src/main/pricing'
import { openingPrompt } from '../src/main/prompts'
import { nextStep } from '../src/main/steps'
import { NOTHING_LIVE, updateLive } from '../src/renderer/src/live'
import { toRows } from '../src/renderer/src/rows'
import { DEFAULT_SETTINGS } from '../src/shared/defaults'
import type { Debate, DebateEvent, Verdict } from '../src/shared/types'

const VERDICT: Verdict = {
  recommendation: 'Run the test.',
  confidence: 'medium',
  summary: 'It is cheap.',
  points: [],
  unresolved: [],
  nextStep: 'Pick a date.'
}

function newDebate(changes: Partial<Debate> = {}): Debate {
  return {
    id: '7a0f2f0e-5f4e-4b7e-9d53-0d8f6f0c1a11',
    createdAt: '2026-01-01T00:00:00.000Z',
    idea: 'Open in a second city',
    facts: 'We have 40 shops.',
    ...structuredClone(DEFAULT_SETTINGS),
    entries: [],
    verdict: null,
    status: 'running',
    error: null,
    cost: 0,
    ...changes
  }
}

/** Says "line 1", "line 2" and so on, and records every prompt it was given. */
function fakeVoice(beforeReply: (turn: number) => void = () => {}) {
  const prompts: string[] = []
  const voice: Voice = {
    async speak({ prompt, onText, onCost, signal }) {
      const turn = prompts.push(prompt)
      beforeReply(turn)
      signal.throwIfAborted()
      const text = `line ${turn}`
      onText(text)
      onCost(0.01)
      return { text, cutShort: false }
    },
    async judge({ prompt, onCost }) {
      prompts.push(prompt)
      onCost(0.02)
      return VERDICT
    }
  }
  return { voice, prompts }
}

function runWith(debate: Debate, voice: Voice) {
  const events: DebateEvent[] = []
  const save = vi.fn()
  return { run: new DebateRun(debate, { voice, save, emit: (event) => events.push(event) }), events, save }
}

const order = (debate: Debate) =>
  debate.entries.map((entry) => (entry.kind === 'note' ? 'note' : `${entry.side}${entry.round}`))

describe('a full debate', () => {
  it('opens on both sides, alternates who answers first, then gets a verdict', async () => {
    const debate = newDebate()
    const { voice, prompts } = fakeVoice()
    await runWith(debate, voice).run.run()

    expect(order(debate)).toEqual(['a1', 'b1', 'a2', 'b2', 'b3', 'a3'])
    expect(debate.status).toBe('done')
    expect(debate.verdict).toEqual(VERDICT)
    expect(debate.cost).toBeCloseTo(0.08)
    expect(prompts).toHaveLength(7)
    expect(nextStep(debate)).toBeNull()
  })

  it('keeps openings blind and shows each rebuttal everything said so far', async () => {
    const { voice, prompts } = fakeVoice()
    await runWith(newDebate(), voice).run.run()

    expect(prompts[0]).not.toContain('line')
    expect(prompts[1]).not.toContain('line 1')
    expect(prompts[2]).toContain('line 1')
    expect(prompts[2]).toContain('line 2')
    expect(prompts[6]).toContain('line 6')
  })
})

describe('notes', () => {
  it('reach the next speaker, and stop being accepted once the judge starts', async () => {
    const debate = newDebate({ rebuttalRounds: 1 })
    const { voice, prompts } = fakeVoice((turn) => {
      if (turn === 3) expect(run.addNote('What about delivery?')).toBe(true)
    })
    const judge = voice.judge
    voice.judge = (request) => {
      expect(run.addNote('Too late')).toBe(false)
      return judge(request)
    }
    const { run } = runWith(debate, voice)
    await run.run()

    expect(debate.status).toBe('done')
    expect(order(debate)).toEqual(['a1', 'b1', 'a2', 'note', 'b2'])
    expect(prompts[3]).toContain('What about delivery?')
    expect(prompts[3]).toContain('Deal with it directly')
  })

  it('are included when an opening has to be given again', () => {
    const debate = newDebate({
      entries: [
        { kind: 'speech', side: 'a', round: 1, text: 'secret opening' },
        { kind: 'note', text: 'Budget is fixed.' }
      ]
    })
    expect(openingPrompt(debate)).toContain('Budget is fixed.')
    expect(openingPrompt(debate)).not.toContain('secret opening')
  })
})

describe('stopping and continuing', () => {
  it('keeps what was said and carries on from the next turn', async () => {
    const debate = newDebate()
    const first = runWith(debate, fakeVoice((turn) => turn === 4 && first.run.stop()).voice)
    await first.run.run()
    expect(debate.status).toBe('stopped')
    expect(debate.error).toBeNull()
    expect(order(debate)).toEqual(['a1', 'b1', 'a2'])

    await runWith(debate, fakeVoice().voice).run.run()
    expect(debate.status).toBe('done')
    expect(order(debate)).toEqual(['a1', 'b1', 'a2', 'b2', 'b3', 'a3'])
  })

  it('keeps the good opening when the other one fails', async () => {
    const debate = newDebate()
    const failing = fakeVoice((turn) => {
      if (turn === 1) throw new FriendlyError('No connection')
    })
    await runWith(debate, failing.voice).run.run()
    expect(debate.status).toBe('failed')
    expect(debate.error).toBe('No connection')
    expect(order(debate)).toEqual(['b1'])
    expect(nextStep(debate)).toEqual({ kind: 'opening', sides: ['a'] })
  })
})

describe('the screen', () => {
  it('drops live text once the same speech is saved', async () => {
    const debate = newDebate()
    const { run, events } = runWith(debate, fakeVoice().voice)
    await run.run()

    let live = {}
    const seen: string[] = []
    for (const event of events) {
      live = updateLive(live, event)
      const current = (live as Record<string, typeof NOTHING_LIVE>)[debate.id]
      if (event.type === 'text') seen.push(current?.speeches[event.side]?.text ?? '')
    }
    expect(seen).toEqual(['line 1', 'line 2', 'line 3', 'line 4', 'line 5', 'line 6'])
    expect(live).toEqual({ [debate.id]: NOTHING_LIVE })
  })

  it('puts a round side by side, and breaks it where a note was heard', () => {
    const rows = toRows(
      [
        { kind: 'speech', side: 'b', round: 1, text: 'b opens' },
        { kind: 'speech', side: 'a', round: 1, text: 'a opens' },
        { kind: 'speech', side: 'a', round: 2, text: 'a answers' },
        { kind: 'note', text: 'hold on' }
      ],
      { judging: false, speeches: { b: { round: 2, text: 'b ans' } } }
    )
    expect(rows.map((row) => (row.kind === 'note' ? 'note' : Object.keys(row.cells).sort().join('')))).toEqual([
      'ab',
      'a',
      'note',
      'b'
    ])
  })
})

describe('cost', () => {
  it('uses the price of the model that answered', () => {
    expect(costOf({ model: 'claude-opus-5-5', inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBe(24)
    expect(costOf({ model: 'claude-haiku-5-5', inputTokens: 200_000, outputTokens: 0 })).toBeCloseTo(0.1)
    expect(costOf({ model: 'something-new', inputTokens: 1_000_000, outputTokens: 0 })).toBe(5)
  })
})
