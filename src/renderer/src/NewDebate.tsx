import { type FormEvent, type KeyboardEvent, useState } from 'react'
import { type Debate, MODELS, type Settings } from '../../shared/types'

interface Props {
  settings: Settings
  hasKey: boolean
  onOpenSettings: () => void
  onStarted: (debate: Debate) => void
}

export function NewDebate({ settings, hasKey, onOpenSettings, onStarted }: Props) {
  const [idea, setIdea] = useState('')
  const [facts, setFacts] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { personas, rebuttalRounds } = settings
  const model = MODELS.find((item) => item.id === settings.model)!

  async function start(event?: FormEvent) {
    event?.preventDefault()
    if (busy) return
    setBusy(true)
    const result = await window.tribunal.startDebate({ idea, facts })
    setBusy(false)
    if (result.ok) onStarted(result.value)
    else setProblem(result.message)
  }

  function startOnShortcut(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.metaKey && hasKey) void start()
  }

  return (
    <div className="chamber chamber--new">
      <div className="chamber__names">
        <h2 className="party party--a">{personas.a.name}</h2>
        <h2 className="party party--b">{personas.b.name}</h2>
      </div>
      <form className="sheet case" onSubmit={start} onKeyDown={startOnShortcut}>
        <label className="field">
          <span className="case__question">What should they argue about?</span>
          <textarea
            autoFocus
            rows={4}
            value={idea}
            onChange={(event) => {
              setIdea(event.target.value)
              setProblem(null)
            }}
            placeholder="Should we open in a second city before the first one is profitable?"
          />
        </label>
        <label className="field">
          <span className="field__label">Facts both sides must use</span>
          <span className="field__help">Numbers, constraints, what you have tried. Without them they can only guess.</span>
          <textarea rows={6} value={facts} onChange={(event) => setFacts(event.target.value)} />
        </label>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        {hasKey ? (
          <div className="case__start">
            <button className="button" type="submit" disabled={busy}>
              {busy ? 'Starting…' : 'Start debate'}
            </button>
            <p>
              Opening statements, {rebuttalRounds} {rebuttalRounds === 1 ? 'round' : 'rounds'} of rebuttals, then a verdict.
              Uses {model.label}.{' '}
              <button type="button" className="link" onClick={onOpenSettings}>
                Change
              </button>
            </p>
          </div>
        ) : (
          <div className="case__start">
            <button className="button" type="button" onClick={onOpenSettings}>
              Add your API key
            </button>
            <p>Tribunal needs an Anthropic API key before a debate can start.</p>
          </div>
        )}
      </form>
    </div>
  )
}
