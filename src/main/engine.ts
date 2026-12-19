import type { Debate, DebateEvent, Side } from '../shared/types'
import { explain, type Voice } from './claude'
import { judgePrompt, judgeSystem, openingPrompt, personaSystem, rebuttalPrompt } from './prompts'
import { nextStep } from './steps'

interface Options {
  voice: Voice
  save: (debate: Debate) => void
  emit: (event: DebateEvent) => void
}

/** Runs one debate from wherever it currently stands until it ends, fails or is stopped. */
export class DebateRun {
  private readonly controller = new AbortController()
  private readonly waitingNotes: string[] = []
  private acceptsNotes = true

  constructor(
    readonly debate: Debate,
    private readonly options: Options
  ) {}

  stop(): void {
    this.controller.abort()
  }

  /** Returns false once the judge has started, because nobody is left to answer. */
  addNote(text: string): boolean {
    if (!this.acceptsNotes || this.controller.signal.aborted) return false
    this.waitingNotes.push(text)
    return true
  }

  async run(): Promise<void> {
    const { debate } = this
    debate.status = 'running'
    debate.error = null
    this.publish()

    try {
      for (let step = nextStep(debate); step; step = nextStep(debate)) {
        if (step.kind === 'opening') {
          await this.openings(step.sides)
        } else if (step.kind === 'rebuttal') {
          await this.speech(step.side, step.round, rebuttalPrompt(debate, step.side, step.round))
        } else {
          this.acceptsNotes = false
          this.options.emit({ type: 'turn', id: debate.id, speaker: 'judge', round: 0 })
          debate.verdict = await this.options.voice.judge({
            ...this.request(judgeSystem(debate), judgePrompt(debate))
          })
        }
        this.controller.signal.throwIfAborted()
        this.deliverNotes()
        this.publish()
      }
      debate.status = 'done'
    } catch (error) {
      if (this.controller.signal.aborted) {
        debate.status = 'stopped'
      } else {
        debate.status = 'failed'
        debate.error = explain(error)
      }
    }
    this.acceptsNotes = false
    // Keep anything typed during the last turn, so it still counts if the debate continues.
    this.deliverNotes()
    this.publish()
  }

  private async openings(sides: Side[]): Promise<void> {
    const prompt = openingPrompt(this.debate)
    // Let both finish even if one fails, so a good opening isn't paid for twice.
    const results = await Promise.allSettled(sides.map((side) => this.speech(side, 1, prompt)))
    const failure = results.find((result) => result.status === 'rejected')
    if (failure) throw failure.reason
  }

  private async speech(side: Side, round: number, prompt: string): Promise<void> {
    const { debate, options } = this
    options.emit({ type: 'turn', id: debate.id, speaker: side, round })
    const { text, cutShort } = await options.voice.speak({
      ...this.request(personaSystem(debate, side), prompt),
      onText: (delta) => options.emit({ type: 'text', id: debate.id, side, text: delta })
    })
    debate.entries.push({ kind: 'speech', side, round, text, ...(cutShort ? { cutShort } : {}) })
    this.publish()
  }

  private request(system: string, prompt: string) {
    return {
      model: this.debate.model,
      system,
      prompt,
      signal: this.controller.signal,
      onCost: (dollars: number) => {
        this.debate.cost += dollars
      }
    }
  }

  private deliverNotes(): void {
    for (const text of this.waitingNotes.splice(0)) this.debate.entries.push({ kind: 'note', text })
  }

  private publish(): void {
    this.options.save(this.debate)
    this.options.emit({ type: 'updated', debate: structuredClone(this.debate) })
  }
}
