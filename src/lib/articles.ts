import { parse } from 'yaml'
import GithubSlugger from 'github-slugger'
import type { ArticleMeta } from './types'
import indexSource from '../data/articles/index.yaml?raw'

const bodies = import.meta.glob<string>('../data/articles/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export interface Article extends ArticleMeta {
  body: string
}

export const articles: Article[] = (parse(indexSource) as ArticleMeta[]).map((meta) => {
  const body = bodies[`../data/articles/${meta.id}.md`]
  if (body === undefined) throw new Error(`Missing article body: ${meta.id}.md`)
  return { ...meta, body }
})

export function findArticle(id: string): Article | undefined {
  return articles.find((a) => a.id === id)
}

export function articlesForSection(sectionId: string): Article[] {
  return articles.filter((a) => a.sections.includes(sectionId))
}

/** Heading slugs exactly as rehype-slug generates them (GitHub style), outside code fences. */
export function headingSlugs(markdown: string): string[] {
  const slugger = new GithubSlugger()
  const slugs: string[] = []
  let inFence = false
  for (const line of markdown.split('\n')) {
    if (/^\s*```/.test(line)) inFence = !inFence
    if (inFence) continue
    const m = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line)
    if (m) slugs.push(slugger.slug(m[1].replace(/[`*_]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')))
  }
  return slugs
}
