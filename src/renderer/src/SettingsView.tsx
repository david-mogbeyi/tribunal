import { type FormEvent, useState } from 'react'
import { DEFAULT_SETTINGS } from '../../shared/defaults'
import { MAX_REBUTTAL_ROUNDS, MODELS, type ModelId, type Persona, type Settings, type Side } from '../../shared/types'

interface Props {
  settings: Settings
  hasKey: boolean
  onSettings: (settings: Settings) => void
  onKey: (hasKey: boolean) => void
}

type Message = { tone: 'good' | 'bad'; text: string } | null

export function SettingsView({ settings, hasKey, onSettings, onKey }: Props) {
  return (
    <div className="settings">
      <h1>Settings</h1>
      <KeyForm hasKey={hasKey} onKey={onKey} />
      <DebateForm settings={settings} onSettings={onSettings} />
    </div>
  )
}

function KeyForm({ hasKey, onKey }: Pick<Props, 'hasKey' | 'onKey'>) {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message>(null)

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)
    const result = await window.tribunal.saveKey(key)
    setBusy(false)
    if (!result.ok) return setMessage({ tone: 'bad', text: result.message })
    setKey('')
    onKey(true)
    setMessage({ tone: 'good', text: 'Key saved. Anthropic accepted it.' })
  }

  async function remove() {
    const result = await window.tribunal.removeKey()
    if (!result.ok) return setMessage({ tone: 'bad', text: result.message })
    onKey(false)
    setMessage({ tone: 'good', text: 'Key removed from this Mac.' })
  }

  return (
    <form className="settings__section" onSubmit={save}>
      <h2>Anthropic API key</h2>
      <p>
        Debates are billed to your Anthropic account. The key is encrypted with your Mac's Keychain and only ever sent to
        Anthropic.{' '}
        <button type="button" className="link" onClick={() => void window.tribunal.openKeyPage()}>
          Create a key
        </button>
      </p>
      <label className="field">
        <span className="field__label">{hasKey ? 'Replace the saved key' : 'API key'}</span>
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={hasKey ? 'A key is saved' : 'sk-ant-…'}
        />
      </label>
      <div className="settings__actions">
        <button className="button" type="submit" disabled={busy || !key.trim()}>
          {busy ? 'Checking…' : 'Save key'}
        </button>
        {hasKey && (
          <button className="button button--quiet" type="button" onClick={() => void remove()}>
            Remove key
          </button>
        )}
        <Feedback message={message} />
      </div>
    </form>
  )
}

function DebateForm({ settings, onSettings }: Pick<Props, 'settings' | 'onSettings'>) {
  const [draft, setDraft] = useState(settings)
  const [message, setMessage] = useState<Message>(null)
  const changed = JSON.stringify(draft) !== JSON.stringify(settings)

  function change(next: Partial<Settings>) {
    setDraft({ ...draft, ...next })
    setMessage(null)
  }

  function changePersona(side: Side, next: Partial<Persona>) {
    change({ personas: { ...draft.personas, [side]: { ...draft.personas[side], ...next } } })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const result = await window.tribunal.saveSettings(draft)
    if (!result.ok) return setMessage({ tone: 'bad', text: result.message })
    setDraft(result.value)
    onSettings(result.value)
    setMessage({ tone: 'good', text: 'Saved. New debates will use this.' })
  }

  return (
    <form className="settings__section" onSubmit={save}>
      <h2>The two personalities</h2>
      <p>
        Give them different things to lose, not just different moods. What each one fears matters more than how they talk.
      </p>
      <div className="settings__personas">
        {(['a', 'b'] as const).map((side) => (
          <fieldset key={side} className={`persona persona--${side}`}>
            <legend>{side === 'a' ? 'Left side' : 'Right side'}</legend>
            <label className="field">
              <span className="field__label">Name</span>
              <input value={draft.personas[side].name} onChange={(event) => changePersona(side, { name: event.target.value })} />
            </label>
            <label className="field">
              <span className="field__label">What they care about and fear</span>
              <textarea
                rows={9}
                value={draft.personas[side].brief}
                onChange={(event) => changePersona(side, { brief: event.target.value })}
              />
            </label>
          </fieldset>
        ))}
      </div>

      <h2>The debate</h2>
      <div className="settings__pair">
        <label className="field">
          <span className="field__label">Rounds of rebuttals</span>
          <select
            value={draft.rebuttalRounds}
            onChange={(event) => change({ rebuttalRounds: Number(event.target.value) })}
          >
            {Array.from({ length: MAX_REBUTTAL_ROUNDS }, (_, index) => (
              <option key={index} value={index + 1}>
                {index + 1}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Model</span>
          <select value={draft.model} onChange={(event) => change({ model: event.target.value as ModelId })}>
            {MODELS.map((model) => (
              <option key={model.id} value={model.id}>
                {model.label} ({model.hint.toLowerCase()})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="settings__actions">
        <button className="button" type="submit" disabled={!changed}>
          Save changes
        </button>
        <button className="button button--quiet" type="button" onClick={() => change(structuredClone(DEFAULT_SETTINGS))}>
          Restore defaults
        </button>
        <Feedback message={message} />
      </div>
    </form>
  )
}

function Feedback({ message }: { message: Message }) {
  if (!message) return null
  return message.tone === 'bad' ? (
    <p className="problem" role="alert">
      {message.text}
    </p>
  ) : (
    <p className="good" role="status">
      {message.text}
    </p>
  )
}
