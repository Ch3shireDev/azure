import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { asMarkdown, fill } from '../lib/answers'
import type { Question } from '../lib/types'
import { Markdown } from './Markdown'

interface Props {
  question: Question
  /** What can be dragged, in the order shown. */
  tokens: string[]
  response: string[]
  /** The answer has been checked. */
  done: boolean
  onChange: (response: string[]) => void
}

/** Questions answered by filling slots: dropdowns, yes/no statements, drag and drop, putting steps in order. */
export function Slots(props: Props) {
  const { question, response, done, onChange } = props
  const slots = question.slots!
  const set = (i: number, value: string) => onChange(response.map((v, j) => (j === i ? value : v)))
  const result = (i: number) =>
    !done ? '' : response[i] === slots[i].answer ? 'slot--right' : 'slot--wrong'

  return (
    <div className="mt-3">
      {question.template && <Markdown className="mb-3">{fill(question, response)}</Markdown>}
      {question.kind === 'drag' || question.kind === 'order' ? (
        <Drag {...props} result={result} />
      ) : (
        <div className="vstack gap-3">
          {slots.map((slot, i) => (
            <div key={slot.label} className={`slot ${result(i)}`}>
              {question.kind === 'yesno' ? (
                <div role="radiogroup" aria-label={slot.label}>
                  <Markdown className="mb-2">{slot.label}</Markdown>
                  <div className="btn-group w-100">
                    {slot.options!.map((option) => (
                      <label key={option} className="btn btn-outline-primary slot__yesno">
                        <input
                          className="visually-hidden"
                          type="radio"
                          name={`${question.id}-${i}`}
                          value={option}
                          checked={response[i] === option}
                          disabled={done}
                          onChange={() => set(i, option)}
                        />
                        {option}
                      </label>
                    ))}
                  </div>
                </div>
              ) : (
                <label className="d-block">
                  <span className="d-block small fw-semibold mb-1">
                    {question.template && `${i + 1}. `}
                    {slot.label}
                  </span>
                  <select
                    className="form-select form-select-lg"
                    value={response[i]}
                    disabled={done}
                    onChange={(e) => set(i, e.target.value)}
                  >
                    <option value="" disabled>
                      Choose…
                    </option>
                    {slot.options!.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Correction show={result(i) === 'slot--wrong'}>{asMarkdown(question, slot.answer)}</Correction>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Correction({ show, children }: { show: boolean; children: string }) {
  if (!show) return null
  return (
    <div className="d-flex gap-2 small mt-2">
      <span className="fw-semibold">Correct:</span>
      <Markdown className="min-w-0">{children}</Markdown>
    </div>
  )
}

interface Moving {
  value: string
  /** The slot it is dragged from, or null for the list of values. */
  from: number | null
  x: number
  y: number
}

/** Pointer events, because HTML drag and drop does not work on touch screens. Tapping does the same without dragging. */
function Drag({ question, tokens, response, done, onChange, result }: Props & { result: (i: number) => string }) {
  const slots = question.slots!
  const once = question.kind === 'order'
  const start = useRef<{ x: number; y: number } | null>(null)
  const dragged = useRef(false)
  /** The pointer has already done the job, so the click that may follow must not repeat it. */
  const handled = useRef(false)
  const [moving, setMoving] = useState<Moving | null>(null)
  const [over, setOver] = useState<number | null>(null)

  const slotAt = (x: number, y: number) => {
    const slot = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-slot]')
    return slot ? Number(slot.dataset.slot) : null
  }

  function drop(value: string, from: number | null, to: number | null) {
    const next = [...response]
    if (from !== null) next[from] = to === null ? '' : next[to]
    if (to !== null) next[to] = value
    onChange(next)
  }

  /** Makes a button draggable; a plain tap calls `tap`. */
  const draggable = (value: string, from: number | null, tap: () => void) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      dragged.current = false
      handled.current = false
      if (!value || e.button !== 0) return
      start.current = { x: e.clientX, y: e.clientY }
      e.currentTarget.setPointerCapture?.(e.pointerId)
    },
    onPointerMove: ({ clientX: x, clientY: y }: PointerEvent) => {
      if (!start.current) return
      if (!dragged.current && Math.hypot(x - start.current.x, y - start.current.y) < 8) return
      dragged.current = true
      setMoving({ value, from, x, y })
      setOver(slotAt(x, y))
      if (y < 70) window.scrollBy(0, -12)
      else if (y > window.innerHeight - 50) window.scrollBy(0, 12)
    },
    onPointerUp: ({ clientX: x, clientY: y }: PointerEvent) => {
      if (!start.current) return
      handled.current = true
      if (!dragged.current) tap()
      else {
        const to = slotAt(x, y)
        if (to !== null || from !== null) drop(value, from, to)
      }
      stop()
    },
    onPointerCancel: stop,
    // Keyboards and screen readers. Not enough for fingers: Chrome skips the click of a tap right after a drag.
    onClick: () => {
      if (!handled.current) tap()
      handled.current = false
    },
  })

  function stop() {
    start.current = null
    setMoving(null)
    setOver(null)
  }

  function place(value: string) {
    const free = response.indexOf('')
    if (free >= 0) drop(value, null, free)
  }

  return (
    <>
      <div className="vstack gap-2">
        {slots.map((slot, i) => (
          <div key={slot.label} data-slot={i} className={`slot ${result(i)}`}>
            <Markdown className="small fw-semibold mb-1">
              {question.template ? `${i + 1}\\. ${slot.label}` : slot.label}
            </Markdown>
            <button
              type="button"
              className={`token slot__target ${response[i] ? '' : 'slot__target--empty'} ${over === i ? 'slot__target--over' : ''}`}
              aria-label={`${slot.label}: ${response[i] || 'empty'}`.replaceAll('`', '')}
              disabled={done || !response[i]}
              {...draggable(response[i], i, () => drop('', null, i))}
            >
              {response[i] ? <Token>{asMarkdown(question, response[i])}</Token> : 'Drop here'}
            </button>
            <Correction show={result(i) === 'slot--wrong'}>{asMarkdown(question, slot.answer)}</Correction>
          </div>
        ))}
      </div>
      {!done && (
        <div className="vstack gap-2 mt-4" role="group" aria-label={once ? 'Steps' : 'Values'}>
          {tokens.map((value) => (
            <button
              key={value}
              type="button"
              className="token"
              disabled={once && response.includes(value)}
              {...draggable(value, null, () => place(value))}
            >
              <Token>{asMarkdown(question, value)}</Token>
            </button>
          ))}
        </div>
      )}
      {moving && (
        <div className="token token--moving" style={{ left: moving.x, top: moving.y }} aria-hidden="true">
          <Token>{asMarkdown(question, moving.value)}</Token>
        </div>
      )}
    </>
  )
}

/** The handle can be dragged in any direction; on the rest, moving a finger up or down scrolls the page. */
function Token({ children }: { children: string }): ReactNode {
  return (
    <>
      <span className="token__handle" aria-hidden="true">
        ⠿
      </span>
      <Markdown className="min-w-0">{children}</Markdown>
    </>
  )
}
