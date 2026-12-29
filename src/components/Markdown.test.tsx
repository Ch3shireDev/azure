import { expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Markdown } from './Markdown'

it('renders [^](url) as numbered superscript links and reuses numbers', () => {
  render(<Markdown>{'A[^](https://a.test/) B[^](https://b.test/) | A[^](https://a.test/) [plain](https://c.test/)'}</Markdown>)
  const cites = screen.getAllByRole('link', { name: /^Source / })
  expect(cites.map((c) => c.textContent)).toEqual(['1', '2', '1'])
  expect(cites[0].closest('sup')).toHaveClass('cite')
  expect(cites[1]).toHaveAttribute('href', 'https://b.test/')
  expect(screen.getByRole('link', { name: 'plain' }).closest('sup')).toBeNull()
})
