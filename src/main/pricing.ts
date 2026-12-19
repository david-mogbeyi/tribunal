/** US dollars per million tokens. Check against https://claude.com/pricing when adding a model. */
interface Price {
  input: number
  output: number
}

const PRICES: Record<string, Price> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  // Anthropic can hand a declined request to one of these instead.
  'claude-opus-5': { input: 5, output: 25 },
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-sonnet-5': { input: 2, output: 10 }
}

/** Haiku 5.5 costs more once the prompt passes 100,000 tokens. */
const HAIKU_LONG_PROMPT: Price = { input: 0.5, output: 2.5 }

export interface Usage {
  model: string
  inputTokens: number
  outputTokens: number
}

export function costOf({ model, inputTokens, outputTokens }: Usage): number {
  const price =
    model === 'claude-haiku-5-5' && inputTokens > 100_000
      ? HAIKU_LONG_PROMPT
      : // An unknown model counts at the highest known price, so the total never looks too low.
        (PRICES[model] ?? { input: 5, output: 25 })
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000
}
