import { describe, expect, it } from 'vitest'
import { shuffle } from './shuffle'

describe('shuffle', () => {
  it('returns a permutation and leaves the input untouched', () => {
    const input = [1, 2, 3, 4]
    const out = shuffle(input)
    expect(out).toHaveLength(4)
    expect([...out].sort()).toEqual([1, 2, 3, 4])
    expect(input).toEqual([1, 2, 3, 4])
  })

  it('puts every element in every position over many runs', () => {
    const seen = Array.from({ length: 4 }, () => new Set<string>())
    for (let i = 0; i < 500; i++) {
      shuffle(['a', 'b', 'c', 'd']).forEach((v, pos) => seen[pos].add(v))
    }
    for (const position of seen) expect(position.size).toBe(4)
  })

  it('is deterministic for an injected random source', () => {
    expect(shuffle(['a', 'b', 'c', 'd'], () => 0)).toEqual(['b', 'c', 'd', 'a'])
  })
})
