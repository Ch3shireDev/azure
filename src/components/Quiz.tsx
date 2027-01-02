import { useEffect, useState } from 'react'
import type { Question } from '../lib/types'
import { shuffle } from '../lib/shuffle'
import { inKoko, showLesson } from '../lib/koko'
import { correctIds, emptyResponse, hint, isComplete, isCorrect, responseOf, rightParts } from '../lib/answers'
import { LETTERS } from '../lib/letters'
import { clearSession, loadSession, saveSession, type Attempt, type QuizSession } from '../lib/progress'
import { AnswerReview } from './AnswerReview'
import { ArticleLink } from './ArticleLink'
import { DifficultyBadge } from './DifficultyBadge'
import { Markdown } from './Markdown'
import { Slots } from './Slots'

export type AnswerHandler = (
  question: Question,
  correct: boolean,
  /** Correct answers in a row in this quiz, this one included. */
  combo: number,
) => Promise<{ points: number; times: number } | null>

interface Props {
  title: string
  questions: Question[]
  /** When set, the run is saved to localStorage after every step and resumed on return. */
  storageKey?: string
  /** Called once per checked answer; resolves to the points earned, or null when they cannot be counted yet. */
  onAnswer?: AnswerHandler
  onFinish?: (correct: number, total: number) => void
  onRestart?: () => void
  random?: () => number
}

function freshSession(questions: Question[], random: () => number): QuizSession {
  return {
    questionIds: questions.map((q) => q.id),
    orders: Object.fromEntries(
      questions.map((q) => [q.id, shuffle(q.tokens ?? q.answers.map((a) => a.id), random)]),
    ),
    index: 0,
    attempts: [],
  }
}

/** A saved run is only reused when it was made for exactly the same questions. */
function restore(key: string | undefined, questions: Question[]): QuizSession | null {
  if (!key) return null
  const saved = loadSession(key)
  if (!saved) return null
  const ids = questions.map((q) => q.id)
  const same =
    saved.questionIds.length === ids.length && saved.questionIds.every((id, i) => id === ids[i])
  return same ? saved : null
}

/** Correct first tries in a row at the end of the run, as in a Koko lesson. */
const comboOf = (attempts: Attempt[]) =>
  attempts.length - 1 - attempts.findLastIndex((a) => !a.correct)

export function Quiz({
  title,
  questions,
  storageKey,
  onAnswer,
  onFinish,
  onRestart,
  random = Math.random,
}: Props) {
  const [initial] = useState(() => restore(storageKey, questions) ?? freshSession(questions, random))
  const [resumed] = useState(() => initial.attempts.length > 0 && initial.index < questions.length)
  const orders = initial.orders
  const [index, setIndex] = useState(initial.index)
  const [attempts, setAttempts] = useState<Attempt[]>(initial.attempts)
  /** Null until the first choice. */
  const [selected, setSelected] = useState<string[] | null>(null)
  const [showReview, setShowReview] = useState(false)

  useEffect(() => {
    if (storageKey) {
      saveSession(storageKey, { questionIds: initial.questionIds, orders, index, attempts })
    }
  }, [storageKey, initial.questionIds, orders, index, attempts])

  // Koko's lesson bar, when Koko shows the app.
  const lesson = index < questions.length
  const hit = Boolean(attempts[index]?.correct)
  useEffect(() => {
    showLesson(
      lesson
        ? {
            value: attempts.length,
            max: questions.length,
            combo: comboOf(attempts),
            hit,
            points: attempts.reduce((sum, a) => sum + (a.points ?? 0), 0),
          }
        : null,
    )
  }, [lesson, hit, attempts, questions.length])
  useEffect(() => () => showLesson(null), [])

  function restart() {
    if (storageKey) clearSession(storageKey)
    onRestart?.()
  }

  if (index >= questions.length) {
    return (
      <Summary
        title={title}
        questions={questions}
        attempts={attempts}
        orders={orders}
        onRestart={onRestart ? restart : undefined}
      />
    )
  }

  const question = questions[index]
  const order = orders[question.id]
  const byId = new Map(question.answers.map((a) => [a.id, a]))
  const attempt = attempts.find((a) => a.questionId === question.id)
  const response = attempt ? responseOf(attempt) : (selected ?? emptyResponse(question))
  const multiple = question.kind === 'multiple'
  const isLast = index === questions.length - 1

  function submit() {
    if (!isComplete(question, response) || attempt) return
    const correct = isCorrect(question, response)
    const next = [...attempts, { questionId: question.id, response, correct }]
    setAttempts(next)
    void onAnswer?.(question, correct, correct ? comboOf(attempts) + 1 : 0).then((reward) => {
      if (!reward) return
      setAttempts((all) => all.map((a) => (a.questionId === question.id ? { ...a, ...reward } : a)))
    })
    if (next.length === questions.length) {
      onFinish?.(next.filter((a) => a.correct).length, questions.length)
    }
  }

  function choose(id: string) {
    if (!multiple) setSelected([id])
    else setSelected(response.includes(id) ? response.filter((r) => r !== id) : [...response, id])
  }

  function wrong() {
    if (question.slots) return `Not quite. ${rightParts(question, response)} of ${question.slots.length} parts are right.`
    const ids = correctIds(question)
    const letters = order.flatMap((id, i) => (ids.includes(id) ? LETTERS[i] : []))
    return letters.length === 1
      ? `Wrong. The correct answer is ${letters[0]}.`
      : `Wrong. The correct answers are ${letters.slice(0, -1).join(', ')} and ${letters.at(-1)}.`
  }

  function goNext() {
    setIndex(index + 1)
    setSelected(null)
    setShowReview(false)
    window.scrollTo?.({ top: 0 })
  }

  return (
    <article>
      {resumed && index > 0 && attempts.length === index && (
        <div className="alert alert-info py-2 small">
          Picked up where you left off. {attempts.filter((a) => a.correct).length} of{' '}
          {attempts.length} correct so far.
        </div>
      )}
      {!inKoko() && (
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
      )}

      <div className="d-flex align-items-center gap-2 mb-2">
        <DifficultyBadge difficulty={question.difficulty} />
        {inKoko() && <h2 className="small text-body-secondary m-0">{title}</h2>}
        {onRestart && (
          <button
            type="button"
            className="btn btn-link btn-sm ms-auto p-0 text-body-secondary"
            onClick={() => {
              if (attempts.length === 0 || window.confirm('Reset this quiz and start over?')) restart()
            }}
          >
            Reset quiz
          </button>
        )}
      </div>

      <Markdown className="fs-6 question">{question.question}</Markdown>

      {hint(question) && <p className="small fw-semibold text-body-secondary mt-3 mb-0">{hint(question)}</p>}

      {question.slots ? (
        <Slots
          key={question.id}
          question={question}
          tokens={order}
          response={response}
          done={Boolean(attempt)}
          onChange={setSelected}
        />
      ) : <fieldset className="list-group mt-3" disabled={Boolean(attempt)}>
        <legend className="visually-hidden">{hint(question) ?? 'Choose one answer'}</legend>
        {order.map((id, i) => {
          const answer = byId.get(id)!
          const chosen = response.includes(id)
          let variant = ''
          if (attempt) {
            if (answer.correct) variant = 'list-group-item-success'
            else if (chosen) variant = 'list-group-item-danger'
            else variant = 'opacity-75'
          } else if (chosen) variant = 'active'
          return (
            <label
              key={id}
              className={`list-group-item list-group-item-action option d-flex gap-3 py-3 ${variant}`}
            >
              <input
                className="visually-hidden option__input"
                type={multiple ? 'checkbox' : 'radio'}
                name={`q-${question.id}`}
                value={id}
                checked={chosen}
                onChange={() => choose(id)}
              />
              <span className="badge rounded-pill text-bg-secondary option__letter">
                {LETTERS[i]}
              </span>
              <Markdown className="flex-grow-1 min-w-0 option__text">{answer.text}</Markdown>
            </label>
          )
        })}
      </fieldset>}

      {attempt && (
        <div
          className={`alert mt-3 mb-0 fw-semibold ${attempt.correct ? 'alert-success' : 'alert-danger'}`}
          role="status"
        >
          {attempt.correct
            ? 'Correct. Don\'t get smug, read the explanation anyway.'
            : wrong()}
          {Boolean(attempt.points) && <div className="small">+{attempt.points} points{(attempt.times ?? 1) > 1 && ` (combo x${attempt.times})`}</div>}
        </div>
      )}

      {attempt && showReview && (
        <AnswerReview question={question} answerOrder={order} response={responseOf(attempt)} />
      )}

      <div className="d-grid d-sm-flex gap-2 mt-3">
        {!attempt && (
          <button
            type="button"
            className="btn btn-primary btn-lg flex-sm-fill"
            disabled={!isComplete(question, response)}
            onClick={submit}
          >
            Check
          </button>
        )}
        {!attempt && <ArticleLink article={question.article} className="btn-lg flex-sm-fill" />}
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
  const points = attempts.reduce((sum, a) => sum + (a.points ?? 0), 0)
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
      {points > 0 && <p className="fw-semibold mb-1">+{points} points</p>}
      <p>{verdict}</p>
      <div className="vstack gap-2">
        {questions.map((q, i) => {
          const attempt = attempts.find((a) => a.questionId === q.id)!
          return (
            <details key={q.id} className="card summary-item">
              <summary className="card-header d-flex gap-2">
                <span
                  className={`badge ${attempt?.correct ? 'text-bg-success' : 'text-bg-danger'} align-self-start`}
                >
                  {attempt.correct ? '✓' : '✗'} {i + 1}
                </span>
                <Markdown className="flex-grow-1 min-w-0 summary-item__q">{q.question}</Markdown>
              </summary>
              <div className="card-body pt-0">
                <AnswerReview question={q} answerOrder={orders[q.id]} response={responseOf(attempt)} />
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
