import { describe, expect, it } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { findSection } from './lib/data'
import { KOKO, connectKoko } from './lib/koko'

/** Stands in for Koko's azure-most.html: every correct answer pays 100 points and reaches level 2. */
function fakeKoko() {
  const sent: Record<string, unknown>[] = []
  connectKoko()
  const { contentWindow } = document.querySelector<HTMLIFrameElement>('iframe')!
  const say = (data: unknown) =>
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, origin: KOKO, source: contentWindow }))
    })
  const state = { level: 1, xp: 0, from: 0, to: 1500, points: 0, streak: 0, chests: 0, theme: 'auto', today: 10, cards: {} as Record<string, unknown> }
  contentWindow!.postMessage = ((message: Record<string, unknown>) => {
    sent.push(message)
    if (message.type === 'answer') state.cards[message.question as string] = message.hit ? { box: 1, due: 13 } : { box: 0, due: 10 }
    if (message.hit) Object.assign(state, { level: 2, xp: 1500, from: 1500, to: 4500, points: 100 })
    const reward = message.type === 'answer' ? { reward: message.hit ? 100 : 0, times: 1 } : {}
    setTimeout(() => say({ id: message.id, state: structuredClone(state), ...reward }))
  }) as Window['postMessage']
  say({ koko: 'ready' })
  return sent
}

function go(hash: string) {
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

describe('<App>', () => {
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
    expect(screen.getByText('Question 1 / 20')).toBeInTheDocument()

    go('#/review/aks')
    expect(screen.getAllByRole('region', { name: 'Explanation' })).toHaveLength(20)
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

  it('queues answers for Koko and shows its reward, level and combo', async () => {
    const user = userEvent.setup()
    const sent = fakeKoko()
    const [first, second] = findSection('aks')!.questions
    const answer = async (id: string) => {
      await user.click(screen.getAllByRole('radio').find((r) => r.getAttribute('value') === id)!)
      await user.click(screen.getByRole('button', { name: 'Check' }))
    }
    render(<App />)
    go('#/quiz/aks')
    await answer(first.answers.find((a) => a.correct)!.id)
    expect(await screen.findByText('+100 points')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Koko level 2')
    expect(screen.getByText('Lv 2')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await answer(second.answers.find((a) => !a.correct)!.id)
    expect(screen.queryByRole('alert')).toBeNull()
    const answers = sent.filter((m) => m.type === 'answer')
    expect(answers).toMatchObject([
      { question: `azure/${first.id}`, topic: 'azure/aks', level: 1, hit: true, combo: 1 },
      { question: `azure/${second.id}`, hit: false, combo: 0 },
    ])
    expect(localStorage.getItem('ai200-koko-outbox-v1')).toBe('[]')

    go('#/')
    expect(screen.getByText('you know 1/20')).toBeInTheDocument()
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
