import { useState } from 'react'
import { Quiz } from './components/Quiz'
import { AnswerReview } from './components/AnswerReview'
import { Markdown } from './components/Markdown'
import { sections, findSection } from './lib/data'
import { domains } from './lib/domains'
import { loadProgress, saveResult, type Progress } from './lib/progress'
import { href, parseHash, useHash } from './lib/route'
import { shuffle } from './lib/shuffle'
import type { Question, Section } from './lib/types'

const MIX_SIZE = 15

export default function App() {
  const route = parseHash(useHash())
  const [progress, setProgress] = useState<Progress>(loadProgress)
  const [attempt, setAttempt] = useState(0)
  const restart = () => setAttempt(attempt + 1)

  let content
  if (route.name === 'quiz' || route.name === 'review') {
    const section = findSection(route.sectionId)
    if (!section) content = <NotFound />
    else if (route.name === 'review') content = <ReviewMode section={section} />
    else
      content = (
        <>
          <h2 className="h5 mb-3">{section.title}</h2>
          <Quiz
            key={`${section.id}-${attempt}`}
            title={section.title}
            questions={section.questions}
            onRestart={restart}
            onFinish={(correct, total) =>
              setProgress(saveResult(section.id, { correct, total, at: new Date().toISOString() }))
            }
          />
        </>
      )
  } else if (route.name === 'mix') {
    content = <Mix key={attempt} onRestart={restart} />
  } else {
    content = <Home progress={progress} />
  }

  return (
    <>
      <nav className="navbar sticky-top bg-body-tertiary border-bottom app-navbar">
        <div className="container app-container">
          {route.name !== 'home' && (
            <a className="btn btn-link text-body px-2 me-1" href="#/" aria-label="Back to all sections">
              ←
            </a>
          )}
          <a className="navbar-brand d-flex align-items-center gap-2 me-auto fw-semibold" href="#/">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" width="28" height="28" />
            AI-200 Quiz
          </a>
        </div>
      </nav>
      <main className="container app-container py-3">{content}</main>
      <footer className="container app-container app-footer border-top text-body-secondary">
        Unofficial study material, not affiliated with Microsoft. Azure is a trademark of
        Microsoft Corporation.
      </footer>
    </>
  )
}

function ReviewMode({ section }: { section: Section }) {
  return (
    <article>
      <h2 className="h5">{section.title}: review mode</h2>
      <p className="text-body-secondary">All questions with answers and full explanations.</p>
      {section.questions.map((q, i) => (
        <div key={q.id} className="mt-4 pt-3 border-top">
          <h3 className="h6 text-body-secondary">Question {i + 1}</h3>
          <Markdown className="question">{q.question}</Markdown>
          <AnswerReview question={q} answerOrder={q.answers.map((a) => a.id)} />
        </div>
      ))}
      <div className="d-grid mt-4">
        <a className="btn btn-primary btn-lg" href={href({ name: 'quiz', sectionId: section.id })}>
          Take the quiz
        </a>
      </div>
    </article>
  )
}

function Mix({ onRestart }: { onRestart: () => void }) {
  const [questions] = useState<Question[]>(() =>
    shuffle(sections.flatMap((s) => s.questions)).slice(0, MIX_SIZE),
  )
  return (
    <>
      <h2 className="h5 mb-3">Random mix ({MIX_SIZE} questions)</h2>
      <Quiz title="Random mix" questions={questions} onRestart={onRestart} />
    </>
  )
}

function Home({ progress }: { progress: Progress }) {
  const total = sections.reduce((n, s) => n + s.questions.length, 0)
  return (
    <>
      <p className="text-body-secondary">
        {sections.length} sections, {total} exam-style questions. Answer order is shuffled on
        every attempt, so memorizing “it was C” won’t save you.
      </p>
      <div className="d-grid">
        <a className="btn btn-primary btn-lg" href={href({ name: 'mix' })}>
          Random mix of {MIX_SIZE} questions
        </a>
      </div>
      {domains.map((domain) => (
        <section key={domain.id} className="mt-4">
          <h2 className="h6 d-flex justify-content-between align-items-baseline gap-2">
            <span>{domain.title}</span>
            <span className="badge text-bg-secondary">{domain.weight}</span>
          </h2>
          <div className="list-group">
            {sections
              .filter((s) => s.domain === domain.id)
              .map((s) => {
                const result = progress[s.id]
                const ok = result && result.correct === result.total
                return (
                  <div key={s.id} className="list-group-item p-0 d-flex">
                    <a
                      className="list-group-item-action flex-grow-1 min-w-0 px-3 py-2 text-decoration-none rounded-start"
                      href={href({ name: 'quiz', sectionId: s.id })}
                    >
                      <div className="fw-semibold text-body">{s.title}</div>
                      <div className="small text-body-secondary">{s.summary}</div>
                      <div className="small mt-1">
                        <span className="text-body-secondary">{s.questions.length} questions</span>
                        {result && (
                          <span className={`badge ms-2 ${ok ? 'text-bg-success' : 'text-bg-warning'}`}>
                            last {result.correct}/{result.total}
                          </span>
                        )}
                      </div>
                    </a>
                    <a
                      className="btn btn-link border-start rounded-0 d-flex align-items-center small px-3"
                      href={href({ name: 'review', sectionId: s.id })}
                      aria-label={`Review: ${s.title}`}
                    >
                      Review
                    </a>
                  </div>
                )
              })}
          </div>
        </section>
      ))}
    </>
  )
}

function NotFound() {
  return (
    <div className="alert alert-warning">
      No such section. <a href="#/">Back to the list</a>.
    </div>
  )
}
