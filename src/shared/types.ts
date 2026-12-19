export type Side = 'a' | 'b'

export interface Persona {
  name: string
  /** What this person cares about, fears and believes. */
  brief: string
}

export type Personas = Record<Side, Persona>

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', hint: 'Sharpest arguments' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', hint: 'About half the price' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', hint: 'Cheapest, for quick tries' }
] as const

export type ModelId = (typeof MODELS)[number]['id']

export const MAX_REBUTTAL_ROUNDS = 4

export interface Settings {
  personas: Personas
  /** Rebuttal rounds, after the opening statements. */
  rebuttalRounds: number
  model: ModelId
}

export interface Speech {
  kind: 'speech'
  side: Side
  /** 1 is the opening statement. Rebuttals start at 2. */
  round: number
  text: string
  /** The reply hit the length limit. */
  cutShort?: boolean
}

/** Something the user said to both sides during the debate. */
export interface Note {
  kind: 'note'
  text: string
}

export type Entry = Speech | Note

export interface VerdictPoint {
  question: string
  winner: Side | 'neither'
  why: string
}

export interface Verdict {
  recommendation: string
  confidence: 'low' | 'medium' | 'high'
  summary: string
  points: VerdictPoint[]
  unresolved: string[]
  nextStep: string
}

export type DebateStatus = 'running' | 'done' | 'stopped' | 'failed'

export interface Debate {
  id: string
  createdAt: string
  idea: string
  facts: string
  personas: Personas
  rebuttalRounds: number
  model: ModelId
  entries: Entry[]
  verdict: Verdict | null
  status: DebateStatus
  error: string | null
  /** US dollars, added up from the token counts Anthropic reports. */
  cost: number
}

export type DebateSummary = Pick<Debate, 'id' | 'createdAt' | 'idea' | 'status'>

export type Speaker = Side | 'judge'

export type DebateEvent =
  | { type: 'updated'; debate: Debate }
  | { type: 'turn'; id: string; speaker: Speaker; round: number }
  | { type: 'text'; id: string; side: Side; text: string }

export interface AppState {
  settings: Settings
  hasKey: boolean
  debates: DebateSummary[]
}

/** Errors cross the IPC boundary as values so their wording survives intact. */
export type Result<T> = { ok: true; value: T } | { ok: false; message: string }

export interface TribunalApi {
  getState(): Promise<Result<AppState>>
  saveSettings(settings: Settings): Promise<Result<Settings>>
  saveKey(key: string): Promise<Result<true>>
  removeKey(): Promise<Result<true>>
  openKeyPage(): Promise<Result<true>>
  startDebate(input: { idea: string; facts: string }): Promise<Result<Debate>>
  getDebate(id: string): Promise<Result<Debate>>
  addNote(id: string, text: string): Promise<Result<boolean>>
  stopDebate(id: string): Promise<Result<true>>
  resumeDebate(id: string): Promise<Result<Debate>>
  /** Resolves to false when the user backs out of the confirmation. */
  deleteDebate(id: string): Promise<Result<boolean>>
  onDebateEvent(listener: (event: DebateEvent) => void): () => void
}
