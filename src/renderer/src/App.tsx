import { useEffect, useState } from 'react'
import type { AppState, Debate, DebateEvent, DebateSummary } from '../../shared/types'
import { DebateView } from './DebateView'
import { type LiveById, NOTHING_LIVE, updateLive } from './live'
import { NewDebate } from './NewDebate'
import { SettingsView } from './SettingsView'

type View = { name: 'new' } | { name: 'settings' } | { name: 'debate'; id: string }

const STATUS_LABEL = { running: 'In session', done: 'Decided', stopped: 'Stopped', failed: 'Interrupted' } as const

export function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [view, setView] = useState<View>({ name: 'new' })
  const [debate, setDebate] = useState<Debate | null>(null)
  const [live, setLive] = useState<LiveById>({})
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    void window.tribunal.getState().then((result) => {
      if (result.ok) setState(result.value)
      else setProblem(result.message)
    })
    return window.tribunal.onDebateEvent((event: DebateEvent) => {
      setLive((all) => updateLive(all, event))
      if (event.type !== 'updated') return
      setDebate((current) => (current?.id === event.debate.id ? event.debate : current))
      setState((current) => current && { ...current, debates: upsert(current.debates, event.debate) })
    })
  }, [])

  async function open(id: string) {
    const result = await window.tribunal.getDebate(id)
    if (!result.ok) return setProblem(result.message)
    setProblem(null)
    setDebate(result.value)
    setView({ name: 'debate', id })
  }

  function go(next: View) {
    setProblem(null)
    setView(next)
  }

  if (!state) return problem ? <p className="problem problem--page">{problem}</p> : null

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Debates">
        <div className="sidebar__drag" />
        <button className="sidebar__new" aria-current={view.name === 'new' ? 'page' : undefined} onClick={() => go({ name: 'new' })}>
          New debate
        </button>
        {state.debates.length > 0 ? (
          <ul className="sidebar__list">
            {state.debates.map((item) => (
              <li key={item.id}>
                <button
                  className="sidebar__item"
                  aria-current={view.name === 'debate' && view.id === item.id ? 'page' : undefined}
                  onClick={() => void open(item.id)}
                >
                  <span className="sidebar__idea">{item.idea}</span>
                  <span className="sidebar__meta">
                    <span>{STATUS_LABEL[item.status]}</span>
                    <time dateTime={item.createdAt}>{shortDate(item.createdAt)}</time>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sidebar__empty">Your debates will be kept here, on this Mac.</p>
        )}
        <button
          className="sidebar__item sidebar__settings"
          aria-current={view.name === 'settings' ? 'page' : undefined}
          onClick={() => go({ name: 'settings' })}
        >
          Settings
        </button>
      </nav>

      <main className="main">
        {problem && (
          <p className="problem problem--bar" role="alert">
            {problem}
          </p>
        )}
        {view.name === 'new' && (
          <NewDebate
            settings={state.settings}
            hasKey={state.hasKey}
            onOpenSettings={() => go({ name: 'settings' })}
            onStarted={(started) => {
              setDebate(started)
              go({ name: 'debate', id: started.id })
            }}
          />
        )}
        {view.name === 'settings' && (
          <SettingsView
            settings={state.settings}
            hasKey={state.hasKey}
            onSettings={(settings) => setState({ ...state, settings })}
            onKey={(hasKey) => setState({ ...state, hasKey })}
          />
        )}
        {view.name === 'debate' && debate && (
          <DebateView
            key={debate.id}
            debate={debate}
            live={live[debate.id] ?? NOTHING_LIVE}
            onDeleted={() => {
              setState({ ...state, debates: state.debates.filter((item) => item.id !== debate.id) })
              go({ name: 'new' })
            }}
          />
        )}
      </main>
    </div>
  )
}

function upsert(list: DebateSummary[], { id, createdAt, idea, status }: Debate): DebateSummary[] {
  const summary = { id, createdAt, idea, status }
  return list.some((item) => item.id === id) ? list.map((item) => (item.id === id ? summary : item)) : [summary, ...list]
}

function shortDate(iso: string): string {
  const date = new Date(iso)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
}
