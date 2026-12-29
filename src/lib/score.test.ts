import { describe, expect, it } from 'vitest'
import { EMPTY_SCORE, LEVEL_COUNT, levelFor, scoreAnswer } from './score'

describe('scoreAnswer', () => {
  it('pays by difficulty plus a capped streak bonus', () => {
    expect(scoreAnswer(EMPTY_SCORE, 'easy', true).points).toBe(10)
    expect(scoreAnswer(EMPTY_SCORE, 'hard', true).points).toBe(30)
    expect(scoreAnswer({ points: 100, streak: 2, bestStreak: 2 }, 'medium', true)).toEqual({
      points: 130,
      streak: 3,
      bestStreak: 3,
    })
    expect(scoreAnswer({ points: 0, streak: 50, bestStreak: 50 }, 'easy', true).points).toBe(35)
  })

  it('resets only the streak on a wrong answer', () => {
    expect(scoreAnswer({ points: 100, streak: 4, bestStreak: 7 }, 'hard', false)).toEqual({
      points: 100,
      streak: 0,
      bestStreak: 7,
    })
  })
})

describe('levelFor', () => {
  it('switches level exactly at the threshold and stops at the top', () => {
    expect(levelFor(0)).toMatchObject({ number: 1, percent: 0 })
    expect(levelFor(49)).toMatchObject({ number: 1, percent: 98 })
    expect(levelFor(50)).toMatchObject({ number: 2, percent: 0 })
    expect(levelFor(99999)).toMatchObject({ number: LEVEL_COUNT, next: undefined, percent: 100 })
  })
})
