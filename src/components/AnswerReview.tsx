import type { Question } from '../lib/types'
import { LETTERS } from '../lib/letters'
import { ArticleLink } from './ArticleLink'
import { Markdown } from './Markdown'

interface Props {
  question: Question
  /** Answer ids in the order shown to the user. */
  answerOrder: string[]
  chosenId?: string
}

/** Full review: topic explanation plus why each answer is right or wrong. */
export function AnswerReview({ question, answerOrder, chosenId }: Props) {
  const byId = new Map(question.answers.map((a) => [a.id, a]))
  return (
    <section className="card mt-3" aria-label="Explanation">
      <div className="card-body">
        <h3 className="h6 card-title">Explanation</h3>
        <Markdown>{question.explanation}</Markdown>
        <div className="d-flex flex-wrap gap-2 mt-3">
          <ArticleLink article={question.article} className="btn-sm" />
          <ArticleLink article={question.docs} className="btn-sm" />
        </div>
      </div>
      <ul className="list-group list-group-flush">
        {answerOrder.map((id, i) => {
          const answer = byId.get(id)!
          const variant = answer.correct ? 'success' : 'danger'
          return (
            <li key={id} className={`list-group-item answer-why answer-why--${variant}`}>
              <div className="d-flex align-items-center gap-2 mb-1">
                <span className={`badge rounded-pill text-bg-${variant}`}>{LETTERS[i]}</span>
                <span className={`small fw-bold text-uppercase text-${variant}-emphasis`}>
                  {answer.correct ? 'Correct' : 'Wrong'}
                </span>
                {chosenId === id && (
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
