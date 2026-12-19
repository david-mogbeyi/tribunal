import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { ModelId, Verdict } from '../shared/types'
import { costOf } from './pricing'
import { verdictSchema } from './schemas'

export interface Request {
  model: ModelId
  system: string
  prompt: string
  signal: AbortSignal
  onCost: (dollars: number) => void
}

/** What the debate engine needs from a model. Tests supply their own. */
export interface Voice {
  speak(request: Request & { onText: (text: string) => void }): Promise<{ text: string; cutShort: boolean }>
  judge(request: Request): Promise<Verdict>
}

/** An error whose message is already written for the user. */
export class FriendlyError extends Error {}

export function createClient(apiKey: string, baseURL = 'https://api.anthropic.com'): Anthropic {
  // Set everything explicitly, so ANTHROPIC_* variables on this Mac can't redirect the key.
  return new Anthropic({ apiKey, authToken: null, baseURL })
}

/** Looks up a model, which is free, to find out whether the key works. */
export async function checkKey(client: Anthropic): Promise<void> {
  try {
    await client.models.retrieve('claude-opus-5-5', undefined, { timeout: 20_000, maxRetries: 1 })
  } catch (error) {
    throw new FriendlyError(explain(error))
  }
}

export function explain(error: unknown): string {
  if (error instanceof FriendlyError) return error.message
  if (error instanceof Anthropic.AuthenticationError) {
    return "Anthropic didn't accept your API key. Check it in Settings, or create a new one."
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return "Your API key isn't allowed to use this model. Choose another model, or check the key's permissions."
  }
  if (error instanceof Anthropic.RateLimitError) {
    return 'Your Anthropic account has hit a rate or spending limit. Wait a minute, then continue.'
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return "Couldn't reach Anthropic. Check your internet connection, then continue."
  }
  if (error instanceof Anthropic.APIError) {
    if (error.type === 'billing_error' || /credit balance/i.test(error.message)) {
      return 'Your Anthropic account is out of credit. Add some in the Anthropic Console, then continue.'
    }
    if (error.type === 'overloaded_error' || (error.status ?? 0) >= 500) {
      return 'Anthropic is busy or having problems. Wait a minute, then continue.'
    }
    return `Anthropic returned an error: ${error.message}`
  }
  return `Something went wrong: ${error instanceof Error ? error.message : String(error)}`
}

export function createVoice(client: Anthropic): Voice {
  async function run(
    { model, system, prompt, signal, onCost }: Request,
    outputConfig: Anthropic.Beta.BetaOutputConfig,
    onText?: (text: string) => void
  ): Promise<{ text: string; cutShort: boolean }> {
    const stream = client.beta.messages.stream(
      {
        model,
        max_tokens: 32_000,
        system,
        messages: [{ role: 'user', content: prompt }],
        output_config: outputConfig,
        // If a safety check declines a harmless request, let Anthropic retry it on the model
        // it recommends. Haiku has no such fallback.
        ...(model === 'claude-haiku-5-5'
          ? {}
          : { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const })
      },
      { signal }
    )
    if (onText) stream.on('text', (delta) => onText(delta))

    const message = await stream.finalMessage()

    const { usage } = message
    const attempts = usage.iterations?.flatMap((attempt) =>
      attempt.type === 'message' || attempt.type === 'fallback_message' ? [attempt] : []
    )
    const billed = attempts?.length ? attempts : [usage]
    for (const attempt of billed) {
      onCost(
        costOf({
          model: ('model' in attempt && attempt.model) || message.model,
          inputTokens: attempt.input_tokens,
          outputTokens: attempt.output_tokens
        })
      )
    }

    if (message.stop_reason === 'refusal') {
      throw new FriendlyError('Claude declined to argue this one. Rewording the idea or the facts may help.')
    }
    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim()
    if (!text) throw new FriendlyError('Claude sent back an empty reply. Continue to try that turn again.')
    return { text, cutShort: message.stop_reason === 'max_tokens' }
  }

  return {
    speak: ({ onText, ...request }) => run(request, { effort: 'medium' }, onText),

    async judge(request) {
      const { text } = await run(request, { effort: 'high', format: betaZodOutputFormat(verdictSchema) })
      try {
        return verdictSchema.parse(JSON.parse(text))
      } catch {
        throw new FriendlyError("The judge's verdict came back incomplete. Continue to ask for it again.")
      }
    }
  }
}
