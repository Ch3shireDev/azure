import { describe, expect, it } from 'vitest'
import { articleLink, href, parseHash } from './route'

describe('hash routing', () => {
  it.each([
    ['', { name: 'home' }],
    ['#/', { name: 'home' }],
    ['#/quiz/cosmos-db', { name: 'quiz', sectionId: 'cosmos-db' }],
    ['#/review/aks', { name: 'review', sectionId: 'aks' }],
    ['#/mix', { name: 'mix' }],
    ['#/articles', { name: 'articles' }],
    ['#/article/cosmos-db', { name: 'article', articleId: 'cosmos-db' }],
    ['#/article/cosmos-db/consistency-levels', { name: 'article', articleId: 'cosmos-db', anchor: 'consistency-levels' }],
    ['#/nonsense', { name: 'home' }],
  ])('parses %s', (hash, route) => {
    expect(parseHash(hash)).toEqual(route)
  })

  it('round-trips href → parseHash', () => {
    const route = { name: 'quiz', sectionId: 'functions' } as const
    expect(parseHash(href(route))).toEqual(route)
  })

  it('turns question article fields into links', () => {
    expect(articleLink('cosmos-db#vector-search')).toEqual({
      href: '#/article/cosmos-db/vector-search',
      external: false,
    })
    expect(articleLink('pgvector')).toEqual({ href: '#/article/pgvector', external: false })
    expect(articleLink('https://learn.microsoft.com/azure/aks/')).toEqual({
      href: 'https://learn.microsoft.com/azure/aks/',
      external: true,
    })
  })
})
