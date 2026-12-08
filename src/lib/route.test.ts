import { describe, expect, it } from 'vitest'
import { href, parseHash } from './route'

describe('hash routing', () => {
  it.each([
    ['', { name: 'home' }],
    ['#/', { name: 'home' }],
    ['#/quiz/cosmos-db', { name: 'quiz', sectionId: 'cosmos-db' }],
    ['#/review/aks', { name: 'review', sectionId: 'aks' }],
    ['#/mix', { name: 'mix' }],
    ['#/nonsense', { name: 'home' }],
  ])('parses %s', (hash, route) => {
    expect(parseHash(hash)).toEqual(route)
  })

  it('round-trips href → parseHash', () => {
    const route = { name: 'quiz', sectionId: 'functions' } as const
    expect(parseHash(href(route))).toEqual(route)
  })
})
