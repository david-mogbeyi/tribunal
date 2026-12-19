import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Debate, Personas, Result, Side, Verdict } from '../../shared/types'
import type { Live } from './live'
import { type Cell, toRows } from './rows'

interface Props {
  debate: Debate
  live: Live
  onDeleted: () => void
}

const SIDES: Side[] = ['a', 'b']

export function DebateView({ debate, live, onDeleted }: Props) {
  const [problem, setProblem] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const following = useRef(debate.status === 'running')
  const rows = toRows(debate.entries, live)
  const running = debate.status === 'running'

  // Follow the argument as it grows, unless the reader has scrolled up.
  useLayoutEffect(() => {
    const element = scroller.current
    if (element && following.current) element.scrollTop = element.scrollHeight
  }, [debate, live])

  // Once decided, bring the start of the verdict into view rather than its end.
  const decided = debate.verdict !== null
  const wasDecided = useRef(decided)
  useEffect(() => {
    if (!decided || wasDecided.current) return
    wasDecided.current = true
    if (following.current) document.getElementById('verdict')?.scrollIntoView({ block: 'start' })
    following.current = false
  }, [decided])

  async function attempt<T>(action: Promise<Result<T>>): Promise<T | null> {
    const result = await action
    setProblem(result.ok ? null : result.message)
    return result.ok ? result.value : null
  }

  return (
    <div className="debate">
      <header className="debate__header">
        <h1 title={debate.idea}>{debate.idea}</h1>
        <p className="debate__status" role="status">
          {statusLine(debate, live)}
        </p>
        <p className="debate__cost" title="Added up from the token counts Anthropic reports for finished turns">
          {formatCost(debate.cost)}
        </p>
        {running ? (
          <button className="button button--quiet" onClick={() => void attempt(window.tribunal.stopDebate(debate.id))}>
            Stop
          </button>
        ) : (
          <>
            {debate.status !== 'done' && (
              <button
                className="button"
                onClick={() => {
                  following.current = true
                  void attempt(window.tribunal.resumeDebate(debate.id))
                }}
              >
                Continue
              </button>
            )}
            <button
              className="button button--quiet"
              onClick={() =>
                void attempt(window.tribunal.deleteDebate(debate.id)).then((deleted) => deleted && onDeleted())
              }
            >
              Delete
            </button>
          </>
        )}
      </header>

      {(problem ?? debate.error) && (
        <p className="problem problem--bar" role="alert">
          {problem ?? debate.error}
        </p>
      )}

      <div
        className="chamber chamber--debate"
        ref={scroller}
        tabIndex={0}
        role="region"
        aria-label="Debate"
        onScroll={({ currentTarget: element }) => {
          following.current = running && element.scrollHeight - element.scrollTop - element.clientHeight < 60
        }}
      >
        <div className="chamber__names chamber__names--sticky">
          {SIDES.map((side) => (
            <h2 key={side} className={`party party--${side}`}>
              {debate.personas[side].name}
            </h2>
          ))}
        </div>

        {debate.facts && (
          <details className="sheet facts">
            <summary>Facts both sides were given</summary>
            <p>{debate.facts}</p>
          </details>
        )}

        {rows.map((row, index) =>
          row.kind === 'note' ? (
            <aside key={index} className="sheet note">
              <h3>You, to both sides</h3>
              <p>{row.text}</p>
            </aside>
          ) : (
            <section key={index} className="round" data-first={row.first} data-opening={row.round === 1 || undefined}>
              {SIDES.map((side) => (
                <Speech
                  key={side}
                  side={side}
                  name={debate.personas[side].name}
                  stage={row.round === 1 ? 'Opening statement' : `Rebuttal ${row.round - 1}`}
                  cell={row.cells[side]}
                />
              ))}
            </section>
          )
        )}

        {live.judging && <p className="sheet deliberating">The judge is weighing both sides.</p>}
        {debate.verdict && <VerdictSheet verdict={debate.verdict} personas={debate.personas} />}
      </div>

      {running && <NoteForm debate={debate} closed={live.judging} />}
    </div>
  )
}

function Speech({ side, name, stage, cell }: { side: Side; name: string; stage: string; cell: Cell | undefined }) {
  if (!cell) return null
  return (
    <article className={`speech speech--${side}`} aria-label={`${name}, ${stage.toLowerCase()}`} aria-busy={cell.live}>
      <h3>{stage}</h3>
      {cell.text ? (
        paragraphs(cell.text).map((text, index) => <p key={index}>{text}</p>)
      ) : (
        <p className="speech__thinking">Thinking…</p>
      )}
      {cell.cutShort && <p className="speech__thinking">This turn hit the length limit and was cut short.</p>}
    </article>
  )
}

function VerdictSheet({ verdict, personas }: { verdict: Verdict; personas: Personas }) {
  return (
    <section className="sheet verdict" id="verdict" aria-labelledby="verdict-title">
      <h2 id="verdict-title">The verdict</h2>
      <p className="verdict__recommendation">{verdict.recommendation}</p>
      <p>{verdict.summary}</p>
      <p className="verdict__confidence">
        {verdict.confidence === 'high' && 'High confidence: this rests mostly on known facts.'}
        {verdict.confidence === 'medium' && 'Medium confidence: some of this rests on assumptions.'}
        {verdict.confidence === 'low' && 'Low confidence: too much depends on things nobody knew.'}
      </p>

      {verdict.points.length > 0 && (
        <>
          <h3>Who won each point</h3>
          <ul className="points">
            {verdict.points.map((point, index) => (
              <li key={index} className={`point point--${point.winner}`}>
                <p className="point__winner">{point.winner === 'neither' ? 'Neither side' : personas[point.winner].name}</p>
                <div>
                  <p className="point__question">{point.question}</p>
                  <p>{point.why}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {verdict.unresolved.length > 0 && (
        <>
          <h3>Still unresolved</h3>
          <ul className="unresolved">
            {verdict.unresolved.map((question, index) => (
              <li key={index}>{question}</li>
            ))}
          </ul>
        </>
      )}

      <h3>Do this next</h3>
      <p>{verdict.nextStep}</p>
    </section>
  )
}

function NoteForm({ debate, closed }: { debate: Debate; closed: boolean }) {
  const [text, setText] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const heard = debate.entries.filter((entry) => entry.kind === 'note').length

  // Once the note shows up in the debate, the waiting message has done its job.
  useEffect(() => setMessage(null), [heard])

  async function send(event: FormEvent) {
    event.preventDefault()
    const result = await window.tribunal.addNote(debate.id, text)
    if (!result.ok) return setMessage(result.message)
    if (!result.value) return setMessage('Too late for this one: the judge has started.')
    setText('')
    setMessage('Both sides will hear this before the next turn.')
  }

  return (
    <form className="note-form" onSubmit={send}>
      <label htmlFor="note">Step in</label>
      <input
        id="note"
        value={text}
        disabled={closed}
        onChange={(event) => setText(event.target.value)}
        placeholder={closed ? 'The arguments are closed' : 'You are both ignoring delivery costs'}
      />
      <button className="button" type="submit" disabled={closed || !text.trim()}>
        Tell both sides
      </button>
      {message && (
        <p className="note-form__message" role="status">
          {message}
        </p>
      )}
    </form>
  )
}

function statusLine(debate: Debate, live: Live): string {
  if (debate.status === 'done') return 'Decided'
  if (debate.status === 'stopped') return 'Stopped'
  if (debate.status === 'failed') return 'Interrupted'
  if (live.judging) return 'The judge is deciding'
  const speaking = SIDES.filter((side) => live.speeches[side])
  if (speaking.length === 2) return 'Both sides are opening'
  const [side] = speaking
  return side ? `${debate.personas[side].name} has the floor` : 'In session'
}

function paragraphs(text: string): string[] {
  return text.split(/\n+/).filter((part) => part.trim())
}

function formatCost(dollars: number): string {
  if (dollars === 0) return '$0.00'
  return dollars < 0.01 ? 'Under $0.01' : `$${dollars.toFixed(2)}`
}
