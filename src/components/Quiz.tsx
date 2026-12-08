import { useState } from 'react'
import type { Question } from '../lib/types'
import { shuffle } from '../lib/shuffle'
import { LETTERS } from '../lib/letters'
import { AnswerReview } from './AnswerReview'
import { Markdown } from './Markdown'

interface Props {
  title: string
  questions: Question[]
  onFinish?: (correct: number, total: number) => void
  onRestart?: () => void
  random?: () => number
}

interface Attempt {
  questionId: string
  chosenId: string
  correct: boolean
}

export function Quiz({ title, questions, onFinish, onRestart, random = Math.random }: Props) {
  const [orders] = useState(() =>
    Object.fromEntries(questions.map((q) => [q.id, shuffle(q.answers.map((a) => a.id), random)])),
  )
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [showReview, setShowReview] = useState(false)

  if (index >= questions.length) {
    return (
      <Summary
        title={title}
        questions={questions}
        attempts={attempts}
        orders={orders}
        onRestart={onRestart}
      />
    )
  }

  const question = questions[index]
  const order = orders[question.id]
  const byId = new Map(question.answers.map((a) => [a.id, a]))
  const attempt = attempts.find((a) => a.questionId === question.id)
  const correctLetter = LETTERS[order.findIndex((id) => byId.get(id)?.correct)]
  const isLast = index === questions.length - 1

  function submit() {
    if (!selected || attempt) return
    const correct = Boolean(byId.get(selected)?.correct)
    const next = [...attempts, { questionId: question.id, chosenId: selected, correct }]
    setAttempts(next)
    if (next.length === questions.length) {
      onFinish?.(next.filter((a) => a.correct).length, questions.length)
    }
  }

  function goNext() {
    setIndex(index + 1)
    setSelected(null)
    setShowReview(false)
    window.scrollTo?.({ top: 0 })
  }

  return (
    <article>
      <div className="d-flex align-items-center gap-3 small text-body-secondary mb-2">
        <span className="text-nowrap">
          Question {index + 1} / {questions.length}
        </span>
        <div
          className="progress flex-grow-1"
          role="progressbar"
          aria-label="Progress"
          aria-valuemin={0}
          aria-valuemax={questions.length}
          aria-valuenow={attempts.length}
          style={{ height: 6 }}
        >
          <div
            className="progress-bar"
            style={{ width: `${(attempts.length / questions.length) * 100}%` }}
          />
        </div>
      </div>

      <Markdown className="fs-6 question">{question.question}</Markdown>

      <fieldset className="list-group mt-3" disabled={Boolean(attempt)}>
        <legend className="visually-hidden">Choose one answer</legend>
        {order.map((id, i) => {
          const answer = byId.get(id)!
          const chosen = (attempt?.chosenId ?? selected) === id
          let variant = ''
          if (attempt) {
            if (answer.correct) variant = 'list-group-item-success'
            else if (attempt.chosenId === id) variant = 'list-group-item-danger'
            else variant = 'opacity-75'
          } else if (chosen) variant = 'active'
          return (
            <label
              key={id}
              className={`list-group-item list-group-item-action option d-flex gap-3 py-3 ${variant}`}
            >
              <input
                className="visually-hidden option__input"
                type="radio"
                name={`q-${question.id}`}
                value={id}
                checked={chosen}
                onChange={() => setSelected(id)}
              />
              <span className="badge rounded-pill text-bg-secondary option__letter">
                {LETTERS[i]}
              </span>
              <Markdown className="flex-grow-1 min-w-0 option__text">{answer.text}</Markdown>
            </label>
          )
        })}
      </fieldset>

      {attempt && (
        <div
          className={`alert mt-3 mb-0 fw-semibold ${attempt.correct ? 'alert-success' : 'alert-danger'}`}
          role="status"
        >
          {attempt.correct
            ? 'Correct. Don\'t get smug, read the explanation anyway.'
            : `Wrong. The correct answer is ${correctLetter}.`}
        </div>
      )}

      {attempt && showReview && (
        <AnswerReview question={question} answerOrder={order} chosenId={attempt.chosenId} />
      )}

      <div className="d-grid d-sm-flex gap-2 mt-3">
        {!attempt && (
          <button
            type="button"
            className="btn btn-primary btn-lg flex-sm-fill"
            disabled={!selected}
            onClick={submit}
          >
            Check
          </button>
        )}
        {attempt && (
          <button
            type="button"
            className="btn btn-outline-secondary btn-lg flex-sm-fill"
            aria-expanded={showReview}
            onClick={() => setShowReview(!showReview)}
          >
            {showReview ? 'Hide explanation' : 'Show explanation'}
          </button>
        )}
        {attempt && (
          <button type="button" className="btn btn-primary btn-lg flex-sm-fill" onClick={goNext}>
            {isLast ? 'See results' : 'Next'}
          </button>
        )}
      </div>
    </article>
  )
}

interface SummaryProps {
  title: string
  questions: Question[]
  attempts: Attempt[]
  orders: Record<string, string[]>
  onRestart?: () => void
}

function Summary({ title, questions, attempts, orders, onRestart }: SummaryProps) {
  const correct = attempts.filter((a) => a.correct).length
  const pct = Math.round((correct / questions.length) * 100)
  const verdict =
    pct === 100
      ? 'Flawless. Microsoft will still find a question no course ever mentioned.'
      : pct >= 70
        ? 'The passing score is 700/1000. Scraping by is still a pass, but don\'t count on luck.'
        : 'Rough. Luckily the exam is not until February 2. Read the explanations below.'
  return (
    <article>
      <h2 className="h4">Results: {title}</h2>
      <p className="display-6 mb-1">
        <strong>
          {correct} / {questions.length}
        </strong>{' '}
        <span className="fs-5 text-body-secondary">({pct}%)</span>
      </p>
      <p>{verdict}</p>
      <div className="vstack gap-2">
        {questions.map((q, i) => {
          const attempt = attempts.find((a) => a.questionId === q.id)!
          return (
            <details key={q.id} className="card summary-item">
              <summary className="card-header d-flex gap-2">
                <span
                  className={`badge ${attempt.correct ? 'text-bg-success' : 'text-bg-danger'} align-self-start`}
                >
                  {attempt.correct ? '✓' : '✗'} {i + 1}
                </span>
                <Markdown className="flex-grow-1 min-w-0 summary-item__q">{q.question}</Markdown>
              </summary>
              <div className="card-body pt-0">
                <AnswerReview question={q} answerOrder={orders[q.id]} chosenId={attempt.chosenId} />
              </div>
            </details>
          )
        })}
      </div>
      <div className="d-grid d-sm-flex gap-2 mt-4">
        {onRestart && (
          <button type="button" className="btn btn-primary btn-lg flex-sm-fill" onClick={onRestart}>
            Try again
          </button>
        )}
        <a className="btn btn-outline-secondary btn-lg flex-sm-fill" href="#/">
          All sections
        </a>
      </div>
    </article>
  )
}
