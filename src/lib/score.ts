import type { Difficulty } from './types'

export interface Score {
  points: number
  /** Correct answers in a row, across quizzes. */
  streak: number
  bestStreak: number
}

export const EMPTY_SCORE: Score = { points: 0, streak: 0, bestStreak: 0 }

const BASE: Record<Difficulty, number> = { easy: 10, medium: 20, hard: 30 }
const STREAK_STEP = 5
const STREAK_MAX = 25

/** A wrong answer costs only the streak, never points. */
export function scoreAnswer(score: Score, difficulty: Difficulty, correct: boolean): Score {
  if (!correct) return { ...score, streak: 0 }
  const streak = score.streak + 1
  const bonus = Math.min(score.streak * STREAK_STEP, STREAK_MAX)
  return {
    points: score.points + BASE[difficulty] + bonus,
    streak,
    bestStreak: Math.max(score.bestStreak, streak),
  }
}

// One flawless pass through all 300 questions is worth roughly 13,000 points.
const LEVELS = [
  { from: 0, name: 'Free Tier' },
  { from: 50, name: 'Trial Subscription' },
  { from: 150, name: 'Pay-As-You-Go' },
  { from: 300, name: 'Basic' },
  { from: 500, name: 'Burstable' },
  { from: 800, name: 'Standard' },
  { from: 1200, name: 'Reserved Instance' },
  { from: 1700, name: 'Zone Redundant' },
  { from: 2300, name: 'General Purpose' },
  { from: 3000, name: 'Memory Optimized' },
  { from: 3800, name: 'Premium' },
  { from: 4700, name: 'Geo-Redundant' },
  { from: 5700, name: 'Business Critical' },
  { from: 6800, name: 'Dedicated' },
  { from: 8000, name: 'Isolated' },
  { from: 9500, name: 'Hyperscale' },
  { from: 11500, name: 'Multi-Region' },
  { from: 14000, name: 'Enterprise Agreement' },
  { from: 17000, name: 'Sovereign Cloud' },
  { from: 21000, name: 'Global Administrator' },
]

export const LEVEL_COUNT = LEVELS.length

export function levelFor(points: number) {
  const index = LEVELS.findLastIndex((l) => points >= l.from)
  const { from, name } = LEVELS[index]
  const next = LEVELS.at(index + 1)
  return {
    number: index + 1,
    name,
    next,
    percent: next ? Math.floor(((points - from) / (next.from - from)) * 100) : 100,
  }
}
