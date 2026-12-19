import { z } from 'zod'
import { MAX_REBUTTAL_ROUNDS, MODELS, type ModelId } from '../shared/types'

const persona = z.object({
  name: z.string().trim().min(1, 'Give both personalities a name.').max(60, 'Keep names under 60 characters.'),
  brief: z
    .string()
    .trim()
    .min(1, 'Describe what each personality cares about.')
    .max(4000, 'Keep each description under 4,000 characters.')
})

const modelIds = MODELS.map((model) => model.id) as [ModelId, ...ModelId[]]

export const settingsSchema = z.object({
  personas: z.object({ a: persona, b: persona }),
  rebuttalRounds: z.number().int().min(1).max(MAX_REBUTTAL_ROUNDS),
  model: z.enum(modelIds)
})

export const caseSchema = z.object({
  idea: z.string().trim().min(1, 'Write the idea you want argued.').max(20_000, 'Keep the idea under 20,000 characters.'),
  facts: z.string().trim().max(200_000, 'Keep the facts under 200,000 characters.')
})

export const noteSchema = z.string().trim().min(1, 'Write something first.').max(4000, 'Keep it under 4,000 characters.')

export const keySchema = z.string().trim().min(1, 'Paste your API key first.').max(500, "That doesn't look like an API key.")

/** Debate ids become file names, so nothing but a UUID is allowed through. */
export const idSchema = z.uuid()

export const verdictSchema = z.object({
  recommendation: z.string().describe('The decision in one or two plain sentences, starting with a verb.'),
  confidence: z.enum(['low', 'medium', 'high']),
  summary: z.string().describe('Why the argument came out this way, in two to four sentences.'),
  points: z
    .array(
      z.object({
        question: z.string().describe('The point in dispute, as a short question.'),
        winner: z.enum(['a', 'b', 'neither']),
        why: z.string().describe('One or two sentences on what decided it.')
      })
    )
    .describe('The two to five disputes that mattered most.'),
  unresolved: z.array(z.string()).describe('Questions the debate could not settle without more facts. Can be empty.'),
  nextStep: z.string().describe('The single most useful thing to do next.')
})
