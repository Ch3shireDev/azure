import { describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import App from './App'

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
    expect(screen.getByText('Question 1 / 3')).toBeInTheDocument()

    go('#/review/aks')
    expect(screen.getAllByRole('region', { name: 'Explanation' })).toHaveLength(3)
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
})
