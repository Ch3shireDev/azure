import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { findSection } from './lib/data'
import { KOKO, connectKoko } from './lib/koko'

/** Stands in for Koko's screen around the app: every correct answer pays 100 points. */
async function fakeKoko() {
  const sent: Record<string, unknown>[] = []
  const koko = document.body.appendChild(document.createElement('iframe')).contentWindow!
  const state = { theme: 'dark', today: 10, cards: {} as Record<string, unknown> }
  koko.postMessage = ((message: Record<string, unknown>) => {
    sent.push(message)
    if (message.type === 'answer') state.cards[message.question as string] = message.hit ? { box: 1, due: 13 } : { box: 0, due: 10 }
    const reward = message.type === 'answer' ? { reward: message.hit ? 100 : 0, times: 1, useful: true } : {}
    const data = { id: message.id, state: structuredClone(state), colors: { '--card': 'red' }, ...reward }
    if (message.id)
      setTimeout(() =>
        act(() => {
          window.dispatchEvent(new MessageEvent('message', { data, origin: KOKO, source: koko }))
        }),
      )
  }) as Window['postMessage']
  window.history.replaceState(null, '', '/?koko')
  vi.stubGlobal('parent', koko)
  await connectKoko()
  return sent
}

function go(hash: string) {
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

const size = findSection('aks')!.questions.length

describe('<App>', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/')
  })

  it('lists all 15 sections grouped by domain on the home page', () => {
    render(<App />)
    expect(screen.getAllByRole('link', { name: /^Review:/ })).toHaveLength(15)
    expect(screen.getByText('Azure Cosmos DB for NoSQL')).toBeInTheDocument()
    expect(screen.getByText('Data stores and caching for AI apps')).toBeInTheDocument()
    expect(screen.getByText(/not affiliated with Microsoft/)).toBeInTheDocument()
  })

  it('opens a quiz and the review mode via the hash', () => {
    render(<App />)
    go('#/quiz/aks')
    expect(screen.getByRole('heading', { name: 'Azure Kubernetes Service' })).toBeInTheDocument()
    expect(screen.getByText(`Question 1 / ${size}`)).toBeInTheDocument()

    go('#/review/aks')
    expect(screen.getAllByRole('region', { name: 'Explanation' })).toHaveLength(size)
  })

  it('renders code blocks with syntax highlighting', () => {
    const { container } = render(<App />)
    go('#/review/log-analytics-kql')
    expect(container.querySelector('code.language-kusto .hljs-keyword')).not.toBeNull()
  })

  it('handles unknown sections', () => {
    render(<App />)
    go('#/quiz/nope')
    expect(screen.getByText(/No such section/)).toBeInTheDocument()
  })

  it('filters questions by difficulty and remembers the choice', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    const picker = screen.getByRole('group', { name: 'Difficulty' })
    await user.click(within(picker).getByRole('button', { name: 'hard' }))
    expect(within(picker).getByRole('button', { name: 'hard' })).toHaveAttribute('aria-pressed', 'true')
    go('#/quiz/aks')
    expect(screen.getByText(/questions · difficulty: hard/)).toBeInTheDocument()
    expect(screen.getByText(/^Question 1 \/ 6$/)).toBeInTheDocument()
    unmount()

    render(<App />)
    expect(screen.getByText(/difficulty: hard/)).toBeInTheDocument()
  })

  it('awards points once per answer, keeps them after a reload and resets them', async () => {
    const user = userEvent.setup()
    const question = findSection('aks')!.questions[0] // easy: 10 points
    const right = question.answers.find((a) => a.correct)!.id
    const { unmount } = render(<App />)
    go('#/quiz/aks')
    await user.click(screen.getAllByRole('radio').find((r) => r.getAttribute('value') === right)!)
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('+10 points')).toBeInTheDocument()
    unmount()

    render(<App />)
    go('#/')
    const card = within(screen.getByRole('region', { name: 'Your points' }))
    expect(card.getByText('10 pts')).toBeInTheDocument()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: 'Reset all progress' }))
    expect(card.getByText('0 pts')).toBeInTheDocument()
    expect(localStorage.getItem('ai200-quiz-score-v1')).toBeNull()
    confirm.mockRestore()
  })

  it('announces a new level with confetti, and stays quiet after a wrong answer', async () => {
    const user = userEvent.setup()
    localStorage.setItem('ai200-quiz-score-v1', '{"points":45,"streak":0,"bestStreak":0}')
    const [first, second] = findSection('aks')!.questions
    const pick = (id: string) =>
      user.click(screen.getAllByRole('radio').find((r) => r.getAttribute('value') === id)!)
    render(<App />)
    go('#/quiz/aks')
    await pick(first.answers.find((a) => a.correct)!.id)
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Level 2: Trial Subscription')
    expect(document.querySelectorAll('.confetti')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await pick(second.answers.find((a) => !a.correct)!.id)
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.querySelectorAll('.confetti')).toHaveLength(1)
  })

  it('inside Koko, hides its own bars, tells Koko what to show and sends it the answers', async () => {
    const user = userEvent.setup()
    const sent = await fakeKoko()
    expect(document.documentElement).toHaveAttribute('data-bs-theme', 'dark')
    expect(document.documentElement.style.getPropertyValue('--card')).toBe('red')
    const lesson = () => sent.findLast((m) => m.type === 'lesson')!.lesson
    const [first, second] = findSection('aks')!.questions
    const answer = async (id: string) => {
      await user.click(screen.getAllByRole('radio').find((r) => r.getAttribute('value') === id)!)
      await user.click(screen.getByRole('button', { name: 'Check' }))
    }
    render(<App />)
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Your points' })).toBeNull()
    go('#/quiz/aks')
    expect(sent).toContainEqual({ type: 'view', hash: '#/quiz/aks', title: 'Azure Kubernetes Service', home: false })
    expect(lesson()).toEqual({ value: 0, max: size, combo: 0, hit: false, points: 0 })
    await answer(first.answers.find((a) => a.correct)!.id)
    expect(await screen.findByText('+100 points')).toBeInTheDocument()
    expect(lesson()).toEqual({ value: 1, max: size, combo: 1, hit: true, points: 100 })

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await answer(second.answers.find((a) => !a.correct)!.id)
    expect(lesson()).toMatchObject({ value: 2, combo: 0, hit: false })
    expect(sent.filter((m) => m.type === 'answer')).toMatchObject([
      { question: `azure/${first.id}`, topic: 'azure/aks', level: 1, hit: true, combo: 1 },
      { question: `azure/${second.id}`, hit: false, combo: 0 },
    ])
    expect(localStorage.getItem('ai200-quiz-score-v1')).toBeNull()

    go('#/')
    expect(lesson()).toBeNull()
    expect(await screen.findByText(`you know 1/${size}`)).toBeInTheDocument()
    expect(screen.getByText(/^1 due for review/)).toBeInTheDocument()
  })

  it('lists articles and opens one', () => {
    render(<App />)
    go('#/articles')
    expect(screen.getByRole('link', { name: /Cosmos DB for AI-200/ })).toBeInTheDocument()
    go('#/article/cosmos-db/consistency-levels')
    expect(screen.getByRole('heading', { name: 'Consistency levels' })).toHaveAttribute(
      'id',
      'consistency-levels',
    )
    expect(screen.getByRole('link', { name: 'Quiz: Azure Cosmos DB for NoSQL' })).toBeInTheDocument()
  })

  it('handles unknown articles', () => {
    render(<App />)
    go('#/article/nope')
    expect(screen.getByText(/No such article/)).toBeInTheDocument()
  })
})
