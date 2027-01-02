import type { Question } from '../lib/types'
import { asMarkdown, fill } from '../lib/answers'
import { LETTERS } from '../lib/letters'
import { ArticleLink } from './ArticleLink'
import { Markdown } from './Markdown'

interface Props {
  question: Question
  /** Answer ids in the order shown to the user. */
  answerOrder: string[]
  /** What the user chose: answer ids, or the value of every slot. */
  response?: string[]
}

/** Full review: topic explanation plus why each answer is right or wrong. */
export function AnswerReview({ question, answerOrder, response }: Props) {
  const byId = new Map(question.answers.map((a) => [a.id, a]))
  return (
    <section className="card mt-3" aria-label="Explanation">
      <div className="card-body">
        <h3 className="h6 card-title">Explanation</h3>
        {question.slots && question.template && (
          <Markdown className="mb-3">{fill(question, question.slots.map((s) => s.answer))}</Markdown>
        )}
        <Markdown>{question.explanation}</Markdown>
        <div className="d-flex flex-wrap gap-2 mt-3">
          <ArticleLink article={question.article} className="btn-sm" />
          <ArticleLink article={question.docs} className="btn-sm" />
        </div>
      </div>
      <ul className="list-group list-group-flush">
        {question.slots?.map((slot, i) => {
          const chosen = response?.[i]
          const wrong = chosen !== undefined && chosen !== slot.answer
          return (
            <li key={slot.label} className={`list-group-item answer-why answer-why--${wrong ? 'danger' : 'success'}`}>
              <Markdown className="small text-body-secondary mb-1">{slot.label}</Markdown>
              <Markdown className="fw-semibold">{asMarkdown(question, slot.answer)}</Markdown>
              {wrong && (
                <div className="small text-danger-emphasis d-flex gap-2">
                  <span className="text-nowrap">Your answer:</span>
                  <Markdown className="min-w-0">{asMarkdown(question, chosen)}</Markdown>
                </div>
              )}
              <Markdown className="text-body-secondary">{slot.why}</Markdown>
            </li>
          )
        })}
        {question.extra?.map((step) => (
          <li key={step.text} className="list-group-item answer-why answer-why--danger">
            <div className="small fw-bold text-uppercase text-danger-emphasis mb-1">Not needed</div>
            <Markdown className="fw-semibold">{step.text}</Markdown>
            <Markdown className="text-body-secondary">{step.why}</Markdown>
          </li>
        ))}
        {!question.slots && answerOrder.map((id, i) => {
          const answer = byId.get(id)!
          const variant = answer.correct ? 'success' : 'danger'
          return (
            <li key={id} className={`list-group-item answer-why answer-why--${variant}`}>
              <div className="d-flex align-items-center gap-2 mb-1">
                <span className={`badge rounded-pill text-bg-${variant}`}>{LETTERS[i]}</span>
                <span className={`small fw-bold text-uppercase text-${variant}-emphasis`}>
                  {answer.correct ? 'Correct' : 'Wrong'}
                </span>
                {response?.includes(id) && (
                  <span className="badge text-bg-secondary ms-auto">Your answer</span>
                )}
              </div>
              <Markdown className="fw-semibold">{answer.text}</Markdown>
              <Markdown className="text-body-secondary">{answer.why}</Markdown>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
