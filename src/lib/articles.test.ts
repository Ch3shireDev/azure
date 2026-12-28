import { describe, expect, it } from 'vitest'
import { articles, articlesForSection, findArticle, headingSlugs } from './articles'
import { findSection, sections } from './data'

describe('articles', () => {
  it('has a body for every index entry, with unique ids', () => {
    expect(articles.length).toBeGreaterThanOrEqual(3)
    expect(new Set(articles.map((a) => a.id)).size).toBe(articles.length)
    for (const a of articles) {
      expect(a.title.trim()).not.toBe('')
      expect(a.summary.trim()).not.toBe('')
      expect(a.body.length, a.id).toBeGreaterThan(1000)
    }
  })

  it('covers every quiz section', () => {
    for (const s of sections) expect(articlesForSection(s.id), s.id).not.toHaveLength(0)
  })

  it('only references sections that exist', () => {
    for (const a of articles) for (const id of a.sections) expect(findSection(id), id).toBeDefined()
  })

  it('maps sections to their articles', () => {
    expect(articlesForSection('cosmos-db').map((a) => a.id)).toEqual(['cosmos-db'])
    expect(articlesForSection('postgresql-pgvector').map((a) => a.id)).toEqual(['pgvector'])
    expect(findArticle('nope')).toBeUndefined()
  })

  it('keeps internal links between articles valid', () => {
    for (const a of articles) {
      for (const [, target, slug] of a.body.matchAll(/\]\(#\/article\/([^)#/]+)(?:\/([^)]+))?\)/g)) {
        const article = findArticle(target)
        expect(article, `${a.id} links to ${target}`).toBeDefined()
        if (slug) expect(headingSlugs(article!.body), `${a.id} links to ${target}`).toContain(slug)
      }
    }
  })
})

describe('headingSlugs', () => {
  it('slugs headings like rehype-slug and skips code fences', () => {
    const md = [
      '# Title',
      '## Partition keys and partitions',
      '```bash',
      '# not a heading',
      '```',
      '## Python SDK (`azure-cosmos`)',
      '## Python SDK (`azure-cosmos`)',
    ].join('\n')
    expect(headingSlugs(md)).toEqual([
      'title',
      'partition-keys-and-partitions',
      'python-sdk-azure-cosmos',
      'python-sdk-azure-cosmos-1',
    ])
  })
})
