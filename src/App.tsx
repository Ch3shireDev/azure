import { useEffect, useState } from 'react'
import { Quiz, type AnswerHandler } from './components/Quiz'
import { AnswerReview } from './components/AnswerReview'
import { DifficultyBadge } from './components/DifficultyBadge'
import { Markdown } from './components/Markdown'
import { articles, findArticle, type Article } from './lib/articles'
import { confetti } from './lib/confetti'
import { sections, findSection } from './lib/data'
import { domains } from './lib/domains'
import {
  KOKO,
  MEDALS,
  inKoko,
  isDue,
  kokoState,
  mastery,
  rank,
  sendAnswer,
  sendFinish,
  sendReset,
  showView,
  useKoko,
  type KokoState,
} from './lib/koko'
import {
  loadDifficulty,
  loadProgress,
  loadScore,
  loadSession,
  resetAllProgress,
  saveDifficulty,
  saveResult,
  saveScore,
  type DifficultyFilter,
  type Progress,
} from './lib/progress'
import { href, parseHash, useHash } from './lib/route'
import { EMPTY_SCORE, LEVEL_COUNT, levelFor, scoreAnswer, type Score } from './lib/score'
import { shuffle } from './lib/shuffle'
import { DIFFICULTIES, type Question, type Section } from './lib/types'

const MIX_SIZE = 20
const allQuestions = sections.flatMap((s) => s.questions)
const byId = new Map(allQuestions.map((q) => [q.id, q]))
const sectionOf = new Map(sections.flatMap((s) => s.questions.map((q) => [q.id, s.id])))

function filterQuestions(questions: Question[], difficulty: DifficultyFilter) {
  return difficulty === 'all' ? questions : questions.filter((q) => q.difficulty === difficulty)
}

const quizKey = (sectionId: string, difficulty: DifficultyFilter) => `${sectionId}:${difficulty}`

export default function App() {
  const hash = useHash()
  const route = parseHash(hash)
  const [progress, setProgress] = useState<Progress>(loadProgress)
  const withKoko = inKoko()
  const koko = useKoko()
  const [score, setScore] = useState<Score>(loadScore)
  const level = levelFor(score.points)
  const [levelUp, setLevelUp] = useState<number | null>(null)
  useEffect(() => {
    if (levelUp === null) return
    const timer = setTimeout(() => setLevelUp(null), 6000)
    return () => clearTimeout(timer)
  }, [levelUp])
  const [difficulty, setDifficultyState] = useState<DifficultyFilter>(loadDifficulty)
  const [attempt, setAttempt] = useState(0)
  const restart = () => setAttempt(attempt + 1)

  const title =
    'sectionId' in route
      ? findSection(route.sectionId)?.title
      : 'articleId' in route
        ? findArticle(route.articleId)?.title
        : { home: 'Azure AI-200', mix: 'Mix', articles: 'Articles' }[route.name]
  useEffect(() => showView(hash, title ?? 'Azure AI-200', route.name === 'home'), [hash, title, route.name])

  function setDifficulty(value: DifficultyFilter) {
    saveDifficulty(value)
    setDifficultyState(value)
  }

  function answerAlone(question: Question, correct: boolean) {
    // Re-read storage so a second open tab does not overwrite points.
    const before = loadScore(score)
    const after = scoreAnswer(before, question.difficulty, correct)
    saveScore(after)
    setScore(after)
    const reached = levelFor(after.points).number
    const promoted = reached > levelFor(before.points).number
    setLevelUp(promoted ? reached : null)
    if (correct) confetti(promoted ? 350 : after.streak % 5 === 0 ? 220 : 120)
    return { points: after.points - before.points, times: 1 }
  }

  async function answer(question: Question, correct: boolean, combo: number) {
    if (!withKoko) return answerAlone(question, correct)
    return sendAnswer(sectionOf.get(question.id)!, question, correct, combo)
  }

  function resetAll() {
    const warning = withKoko
      ? 'Forget all answers, results and saved quizzes? Your Koko points and level stay. This cannot be undone.'
      : 'Reset all points, scores and saved quizzes? This cannot be undone.'
    if (!window.confirm(warning)) return
    resetAllProgress()
    setProgress({})
    if (withKoko) void sendReset()
    else setScore(EMPTY_SCORE)
    setLevelUp(null)
    setAttempt(attempt + 1)
  }

  let content
  if (route.name === 'quiz' || route.name === 'review') {
    const section = findSection(route.sectionId)
    if (!section) content = <NotFound what="section" />
    else if (route.name === 'review') content = <ReviewMode section={section} />
    else {
      const key = quizKey(section.id, difficulty)
      const questions = filterQuestions(section.questions, difficulty)
      content = (
        <>
          {!withKoko && (
            <>
              <h2 className="h5 mb-1">{section.title}</h2>
              <p className="small text-body-secondary mb-3">
                {questions.length} questions · difficulty: {difficulty}
              </p>
            </>
          )}
          {questions.length === 0 ? (
            <div className="alert alert-warning">No questions at this difficulty.</div>
          ) : (
            <Quiz
              key={`${key}-${attempt}`}
              title={section.title}
              questions={questions}
              storageKey={key}
              onRestart={restart}
              onAnswer={answer}
              onFinish={(correct, total) => {
                setProgress(saveResult(key, { correct, total, at: new Date().toISOString() }))
                if (withKoko) void sendFinish(correct, total)
              }}
            />
          )}
        </>
      )
    }
  } else if (route.name === 'mix') {
    content = (
      <Mix
        key={`${difficulty}-${attempt}`}
        difficulty={difficulty}
        onRestart={restart}
        onAnswer={answer}
      />
    )
  } else if (route.name === 'articles') {
    content = <ArticleList />
  } else if (route.name === 'article') {
    const article = findArticle(route.articleId)
    content = article ? (
      <ArticleView article={article} anchor={route.anchor} />
    ) : (
      <NotFound what="article" />
    )
  } else {
    content = (
      <Home
        progress={progress}
        score={score}
        koko={koko}
        difficulty={difficulty}
        onDifficulty={setDifficulty}
        onResetAll={resetAll}
      />
    )
  }

  return (
    <>
      {!withKoko && <nav className="navbar sticky-top bg-body-tertiary border-bottom app-navbar">
        <div className="container app-container">
          {route.name === 'home' && (
            <a className="btn btn-link text-body px-2 me-1" href={`${KOKO}/`} aria-label="Back to Koko">
              ←
            </a>
          )}
          {route.name !== 'home' && (
            <a className="btn btn-link text-body px-2 me-1" href="#/" aria-label="Back to all sections">
              ←
            </a>
          )}
          <a className="navbar-brand d-flex align-items-center gap-2 me-auto fw-semibold" href="#/" aria-label="AI-200 Quiz">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" width="28" height="28" />
            <span className={route.name === 'home' ? '' : 'd-none d-sm-inline'}>AI-200 Quiz</span>
          </a>
          <span className="small text-nowrap me-3">
            {route.name !== 'home' && (
              <span className="badge text-bg-primary me-2" title={level.name}>
                Lv {level.number}
              </span>
            )}
            <span key={score.points} className="fw-semibold pop">
              {score.points}
            </span>{' '}
            pts
            {score.streak > 1 && (
              <span key={score.streak} className="ms-2 pop" title={`${score.streak} correct in a row`}>
                <span aria-hidden="true">🔥</span>
                <span className="visually-hidden">Streak: </span>
                {score.streak}
              </span>
            )}
          </span>
          <a className="nav-link small" href={href({ name: 'articles' })}>
            Articles
          </a>
        </div>
        {route.name !== 'home' && (
          <div className="progress level-bar rounded-0" aria-hidden="true">
            <div className="progress-bar" style={{ width: `${level.percent}%` }} />
          </div>
        )}
      </nav>}
      {levelUp !== null && (
        <div className="alert alert-warning alert-dismissible shadow level-toast" role="alert">
          <div className="fw-semibold">
            🎉 Level {level.number}: {level.name}
          </div>
          <div className="small">Promoted. The salary stays the same.</div>
          <button
            type="button"
            className="btn-close"
            aria-label="Close"
            onClick={() => setLevelUp(null)}
          />
        </div>
      )}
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
          <h3 className="h6 text-body-secondary d-flex align-items-center gap-2">
            Question {i + 1} <DifficultyBadge difficulty={q.difficulty} />
          </h3>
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

const MIX_KEY = 'mix'

function Mix({
  difficulty,
  onRestart,
  onAnswer,
}: {
  difficulty: DifficultyFilter
  onRestart: () => void
  onAnswer: AnswerHandler
}) {
  const key = `${MIX_KEY}:${difficulty}`
  const [questions] = useState<Question[]>(() => {
    // Resume a saved mix if there is one, otherwise draw a new one.
    const saved = loadSession(key)
    const restored = saved?.questionIds.map((id) => byId.get(id)).filter((q) => q !== undefined)
    if (saved && restored && restored.length === saved.questionIds.length) return restored
    const koko = kokoState()
    return shuffle(filterQuestions(allQuestions, difficulty))
      .sort((a, b) => rank(a, koko) - rank(b, koko))
      .slice(0, MIX_SIZE)
  })
  return (
    <>
      {!inKoko() && (
        <>
          <h2 className="h5 mb-1">Random mix</h2>
          <p className="small text-body-secondary mb-3">
            {questions.length} questions from all sections · difficulty: {difficulty}
          </p>
        </>
      )}
      <Quiz
        title={inKoko() ? 'Mix' : 'Random mix'}
        questions={questions}
        storageKey={key}
        onRestart={onRestart}
        onAnswer={onAnswer}
        onFinish={(correct, total) => {
          if (inKoko()) void sendFinish(correct, total)
        }}
      />
    </>
  )
}

function DifficultyPicker({
  value,
  onChange,
}: {
  value: DifficultyFilter
  onChange: (v: DifficultyFilter) => void
}) {
  const options: DifficultyFilter[] = ['all', ...DIFFICULTIES]
  return (
    <div className="btn-group w-100" role="group" aria-label="Difficulty">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          className={`btn btn-sm ${value === o ? 'btn-primary' : 'btn-outline-secondary'} text-capitalize`}
          aria-pressed={value === o}
          onClick={() => onChange(o)}
        >
          {o}
        </button>
      ))}
    </div>
  )
}

function ScoreCard({ score }: { score: Score }) {
  const level = levelFor(score.points)
  return (
    <section className="card mb-3" aria-label="Your points">
      <div className="card-body py-2">
        <div className="d-flex justify-content-between align-items-baseline gap-2">
          <span className="fw-semibold">
            Level {level.number}
            <span className="fw-normal text-body-secondary">/{LEVEL_COUNT}</span>: {level.name}
          </span>
          <span className="text-nowrap">{score.points} pts</span>
        </div>
        <div
          className="progress my-2"
          role="progressbar"
          aria-label="Progress to the next level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={level.percent}
          style={{ height: 6 }}
        >
          <div className="progress-bar" style={{ width: `${level.percent}%` }} />
        </div>
        <div className="small text-body-secondary d-flex justify-content-between gap-2">
          <span>
            {level.next
              ? `${level.next.from - score.points} pts to ${level.next.name}`
              : 'Top tier. The invoice is in the mail.'}
          </span>
          <span className="text-nowrap">Best streak: {score.bestStreak}</span>
        </div>
      </div>
    </section>
  )
}

function Home({
  progress,
  score,
  koko,
  difficulty,
  onDifficulty,
  onResetAll,
}: {
  progress: Progress
  score: Score
  koko: KokoState | null
  difficulty: DifficultyFilter
  onDifficulty: (v: DifficultyFilter) => void
  onResetAll: () => void
}) {
  const total = allQuestions.length
  const due = allQuestions.filter((q) => isDue(q, koko)).length
  return (
    <>
      <p className="text-body-secondary">
        {sections.length} sections, {total} exam-style questions. Answer order is shuffled on
        every attempt, so memorizing “it was C” won’t save you. {inKoko()
          ? 'Points, levels and reviews are saved in Koko, on this device.'
          : 'Your progress is saved on this device.'}
      </p>
      {!inKoko() && <ScoreCard score={score} />}
      <div className="mb-3">
        <div className="small text-body-secondary mb-1">Difficulty</div>
        <DifficultyPicker value={difficulty} onChange={onDifficulty} />
      </div>
      <div className="d-grid">
        <a className="btn btn-primary btn-lg" href={href({ name: 'mix' })}>
          {inKoko() ? 'Mix' : 'Random mix'} of {MIX_SIZE} questions
        </a>
      </div>
      {inKoko() && (
        <p className="small text-body-secondary mt-2 mb-2">
          {due > 0
            ? `${due} due for review. They come first, because forgetting is free and the exam is not.`
            : 'Reviews that are due come first, then questions you have not seen yet.'}
        </p>
      )}
      {inKoko() && (
        <div className="d-grid">
          <a className="btn btn-outline-secondary btn-lg" href={href({ name: 'articles' })}>
            Articles
          </a>
        </div>
      )}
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
                const key = quizKey(s.id, difficulty)
                const result = progress[key]
                const session = loadSession(key)
                const count = filterQuestions(s.questions, difficulty).length
                const inProgress = session && session.attempts.length > 0 && session.index < count
                const { known, medal } = mastery(s, koko)
                const ok = result && result.correct === result.total
                return (
                  <div key={s.id} className="list-group-item p-0 d-flex">
                    <a
                      className="list-group-item-action flex-grow-1 min-w-0 px-3 py-2 text-decoration-none rounded-start"
                      href={href({ name: 'quiz', sectionId: s.id })}
                    >
                      <div className="fw-semibold text-body">
                        {s.title} {MEDALS[medal]}
                      </div>
                      <div className="small text-body-secondary">{s.summary}</div>
                      <div className="small mt-1 d-flex flex-wrap gap-2 align-items-center">
                        <span className="text-body-secondary">{count} questions</span>
                        {known > 0 && (
                          <span className="text-body-secondary">
                            you know {known}/{s.questions.length}
                          </span>
                        )}
                        {inProgress && (
                          <span className="badge text-bg-info">
                            in progress {session.attempts.length}/{count}
                          </span>
                        )}
                        {result && (
                          <span className={`badge ${ok ? 'text-bg-success' : 'text-bg-warning'}`}>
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
      <div className="d-grid mt-4">
        <button type="button" className="btn btn-outline-danger btn-sm" onClick={onResetAll}>
          Reset all progress
        </button>
      </div>
    </>
  )
}

function ArticleList() {
  return (
    <>
      <h2 className="h5 mb-3">Articles</h2>
      <div className="list-group">
        {articles.map((a) => (
          <a
            key={a.id}
            className="list-group-item list-group-item-action"
            href={href({ name: 'article', articleId: a.id })}
          >
            <div className="fw-semibold">{a.title}</div>
            <div className="small text-body-secondary">{a.summary}</div>
          </a>
        ))}
      </div>
    </>
  )
}

function ArticleView({ article, anchor }: { article: Article; anchor?: string }) {
  useEffect(() => {
    if (anchor) document.getElementById(anchor)?.scrollIntoView?.({ block: 'start', behavior: 'instant' })
    else window.scrollTo?.({ top: 0 })
  }, [article.id, anchor])
  const quizzes = article.sections.map((id) => findSection(id)).filter((s) => s !== undefined)
  return (
    <article className="article">
      <Markdown slugs>{article.body}</Markdown>
      {quizzes.length > 0 && (
        <div className="d-grid gap-2 mt-4">
          {quizzes.map((s) => (
            <a key={s.id} className="btn btn-primary" href={href({ name: 'quiz', sectionId: s.id })}>
              Quiz: {s.title}
            </a>
          ))}
        </div>
      )}
    </article>
  )
}

function NotFound({ what }: { what: string }) {
  return (
    <div className="alert alert-warning">
      No such {what}. <a href="#/">Back to the list</a>.
    </div>
  )
}

