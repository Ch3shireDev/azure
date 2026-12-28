import { describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { findSection } from './lib/data'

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

  it('awards points once per answer, keeps them after a reload and resets them', async () => {
    const user = userEvent.setup()
    const question = findSection('aks')!.questions[0] // easy: 10 points
    const right = question.answers.find((a) => a.correct)!.id
    const { unmount } = render(<App />)
    go('#/quiz/aks')
    await user.click(screen.getAllByRole('radio').find((r) => r.getAttribute('value') === right)!)
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('status')).toHaveTextContent('+10 points')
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
