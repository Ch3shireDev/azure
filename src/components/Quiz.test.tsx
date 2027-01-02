import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Quiz } from './Quiz'
import { findSection, sections } from '../lib/data'

const section = findSection('cosmos-db')!
const three = section.questions.filter((q) => !q.kind).slice(0, 3)
const find = (id: string) => sections.flatMap((s) => s.questions).find((q) => q.id === id)!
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
    const q = three[0]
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
    render(<Quiz title="t" questions={[three[1]]} />)
    await user.click(optionLabels()[0])
    await user.click(screen.getByRole('button', { name: 'Check' }))
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
  })

  it('offers the article before answering and Microsoft Learn only in the explanation', async () => {
    const user = userEvent.setup()
    const q = {
      ...three[0],
      article: 'cosmos-db#consistency-levels',
      docs: 'https://learn.microsoft.com/azure/cosmos-db/',
    }
    render(<Quiz title="t" questions={[q]} />)
    expect(screen.getByRole('link', { name: 'Read article' })).toHaveAttribute(
      'href',
      '#/article/cosmos-db/consistency-levels',
    )
    await user.click(optionLabels()[0])
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.queryByRole('link')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Show explanation' }))
    const review = within(screen.getByRole('region', { name: 'Explanation' }))
    expect(review.getByRole('link', { name: 'Read article' })).toBeInTheDocument()
    expect(review.getByRole('link', { name: /Read on Microsoft Learn/ })).toHaveAttribute(
      'target',
      '_blank',
    )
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

  const check = () => screen.getByRole('button', { name: 'Check' })

  it('accepts several correct answers only when all of them are chosen', async () => {
    const user = userEvent.setup()
    const q = find('cosmos-push-model')
    const onAnswer = vi.fn().mockResolvedValue(null)
    render(<Quiz title="t" questions={[q]} random={() => 0.999} onAnswer={onAnswer} />)
    const boxes = screen.getAllByRole('checkbox')
    await user.click(boxes[0]) // a
    expect(check()).toBeDisabled()
    await user.click(boxes[1]) // b, wrong
    await user.click(check())
    expect(onAnswer).toHaveBeenCalledWith(q, false, 0)
    expect(screen.getByRole('status')).toHaveTextContent('Wrong. The correct answers are A and C.')
  })

  it('fills dropdowns into the code and counts the right parts', async () => {
    const user = userEvent.setup()
    const q = find('pg-tls-verify-full')
    const { container } = render(<Quiz title="t" questions={[q]} />)
    const [mode, file] = screen.getAllByRole('combobox')
    await user.selectOptions(mode, '"verify-full"')
    expect(check()).toBeDisabled()
    await user.selectOptions(file, 'sslkey')
    expect(container.querySelector('pre')).toHaveTextContent('sslmode="verify-full", sslkey=')
    await user.click(check())
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2 parts are right')
    await user.click(screen.getByRole('button', { name: 'Show explanation' }))
    expect(within(screen.getByRole('region', { name: 'Explanation' })).getByText('Your answer:')).toBeInTheDocument()
  })

  it('answers yes/no statements', async () => {
    const user = userEvent.setup()
    const q = find('pg-prepared-rag')
    render(<Quiz title="t" questions={[q]} />)
    const groups = screen.getAllByRole('radiogroup')
    for (const [i, slot] of q.slots!.entries()) {
      await user.click(within(groups[i]).getByRole('radio', { name: slot.answer }))
    }
    await user.click(check())
    expect(screen.getByRole('status')).toHaveTextContent('Correct')
  })

  it('puts steps in order by tapping, and remembers the answer after a remount', async () => {
    const user = userEvent.setup()
    const q = find('redis-outbox-order')
    const { unmount } = render(<Quiz title="t" questions={[q]} storageKey="order" />)
    const steps = within(screen.getByRole('group', { name: 'Steps' }))
    const step = (text: string) => steps.getByRole('button', { name: new RegExp(text) })
    await user.click(step('Mark the intent'))
    expect(step('Mark the intent')).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /^Step 1: Mark/ })) // takes it back
    for (const s of q.steps!) await user.click(step(s.text))
    await user.click(check())
    expect(screen.getByRole('status')).toHaveTextContent('Correct')
    unmount()

    render(<Quiz title="t" questions={[q]} storageKey="order" />)
    expect(screen.getByRole('status')).toHaveTextContent('Correct')
  })

  it('shows runs saved before there were other kinds of questions', () => {
    const q = three[0]
    const ids = q.answers.map((a) => a.id)
    const chosenId = q.answers.find((a) => !a.correct)!.id
    localStorage.setItem(
      'ai200-quiz-session-v1:old',
      JSON.stringify({ questionIds: [q.id], orders: { [q.id]: ids }, index: 0, attempts: [{ questionId: q.id, chosenId, correct: false }] }),
    )
    render(<Quiz title="t" questions={[q]} storageKey="old" />)
    expect(screen.getByRole('status')).toHaveTextContent('Wrong')
    expect(screen.getAllByRole('radio')[ids.indexOf(chosenId)]).toBeChecked()
  })
})
