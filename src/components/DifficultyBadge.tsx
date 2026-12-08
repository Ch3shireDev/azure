import type { Difficulty } from '../lib/types'

const variant: Record<Difficulty, string> = {
  easy: 'text-bg-success',
  medium: 'text-bg-warning',
  hard: 'text-bg-danger',
}

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  return <span className={`badge ${variant[difficulty]} text-uppercase`}>{difficulty}</span>
}
