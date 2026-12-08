import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Quiz } from './Quiz'
import { findSection } from '../lib/data'

const section = findSection('cosmos-db')!
const three = section.questions.slice(0, 3)
const plain = (md: string) => md.replace(/`/g, '').trim()

function optionLabels() {
  return screen.getAllByRole('radio').map((r) => r.closest('label')!)
}

function labelFor(text: string) {
  const label = optionLabels().find((l) => l.textContent?.includes(plain(text)))
  if (!label) throw new Error(`No option with text ${text}`)
  return label
}

describe('<Quiz>', () => {
  it('shows answers in the order given by the random source', () => {
    const q = section.questions[0]
    render(<Quiz title="t" questions={[q]} random={() => 0} />)
    // shuffle with random() = 0 rotates [a,b,c,d] → [b,c,d,a]
    const expected = ['b', 'c', 'd', 'a'].map((id) => plain(q.answers.find((a) => a.id === id)!.text))
    optionLabels().forEach((label, i) => expect(label.textContent).toContain(expected[i]))
  })

  it('walks through a section, reviews answers and reports the score', async () => {
    const user = userEvent.setup()
    const onFinish = vi.fn()
    render(<Quiz title="Cosmos" questions={three} onFinish={onFinish} />)

    const check = screen.getByRole('button', { name: 'Check' })
    expect(check).toBeDisabled()

    // Q1: correct answer
    const q1 = three[0]
    await user.click(labelFor(q1.answers.find((a) => a.correct)!.text))
    await user.click(check)
    expect(screen.getByRole('status')).toHaveTextContent('Correct')

    // expanded review explains every option
    await user.click(screen.getByRole('button', { name: 'Show explanation' }))
    const review = screen.getByRole('region', { name: 'Explanation' })
    expect(within(review).getAllByText('Wrong')).toHaveLength(3)
    expect(within(review).getAllByText('Correct')).toHaveLength(1)
    expect(within(review).getByText('Your answer')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))

    // Q2 and Q3: wrong answers
    for (const q of three.slice(1)) {
      await user.click(labelFor(q.answers.find((a) => !a.correct)!.text))
      await user.click(screen.getByRole('button', { name: 'Check' }))
      expect(screen.getByRole('status')).toHaveTextContent(/^Wrong\. The correct answer is [A-D]\.$/)
      await user.click(screen.getByRole('button', { name: /Next|See results/ }))
    }

    expect(onFinish).toHaveBeenCalledWith(1, 3)
    expect(screen.getByRole('heading', { name: 'Results: Cosmos' })).toBeInTheDocument()
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
  })

  it('locks the answers after checking', async () => {
    const user = userEvent.setup()
    render(<Quiz title="t" questions={[section.questions[1]]} />)
    await user.click(optionLabels()[0])
    await user.click(screen.getByRole('button', { name: 'Check' }))
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
  })

  it('links to the article that explains the question', async () => {
    const user = userEvent.setup()
    const q = { ...three[0], article: 'cosmos-db#consistency-levels' }
    render(<Quiz title="t" questions={[q]} />)
    expect(screen.queryByRole('link', { name: /article that explains/ })).toBeNull()
    await user.click(optionLabels()[0])
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('link', { name: /article that explains/ })).toHaveAttribute(
      'href',
      '#/article/cosmos-db/consistency-levels',
    )
  })

  it('names the external site for Learn links', async () => {
    const user = userEvent.setup()
    const q = { ...three[0], article: 'https://learn.microsoft.com/azure/cosmos-db/' }
    render(<Quiz title="t" questions={[q]} />)
    await user.click(optionLabels()[0])
    await user.click(screen.getByRole('button', { name: 'Check' }))
    const link = screen.getByRole('link', { name: /Read on Microsoft Learn/ })
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('remembers the run and resumes it after a remount', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<Quiz title="t" questions={three} storageKey="test" />)
    await user.click(labelFor(three[0].answers.find((a) => a.correct)!.text))
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Question 2 / 3')).toBeInTheDocument()
    unmount()

    render(<Quiz title="t" questions={three} storageKey="test" />)
    expect(screen.getByText('Question 2 / 3')).toBeInTheDocument()
    expect(screen.getByText(/Picked up where you left off\. 1 of 1 correct/)).toBeInTheDocument()
  })

  it('does not resume a run saved for different questions', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<Quiz title="t" questions={three} storageKey="test" />)
    await user.click(optionLabels()[0])
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    unmount()

    render(<Quiz title="t" questions={three.slice(1)} storageKey="test" />)
    expect(screen.getByText('Question 1 / 2')).toBeInTheDocument()
  })

  it('resets the quiz after confirmation', async () => {
    const user = userEvent.setup()
    const onRestart = vi.fn()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<Quiz title="t" questions={three} storageKey="test" onRestart={onRestart} />)
    await user.click(optionLabels()[0])
    await user.click(screen.getByRole('button', { name: 'Check' }))
    await user.click(screen.getByRole('button', { name: 'Reset quiz' }))
    expect(confirm).toHaveBeenCalled()
    expect(onRestart).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('ai200-quiz-session-v1:test')).toBeNull()
    confirm.mockRestore()
  })
})
