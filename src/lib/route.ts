import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'quiz'; sectionId: string }
  | { name: 'review'; sectionId: string }
  | { name: 'mix' }
  | { name: 'articles' }
  | { name: 'article'; articleId: string; anchor?: string }

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  if (parts[0] === 'quiz' && parts[1]) return { name: 'quiz', sectionId: parts[1] }
  if (parts[0] === 'review' && parts[1]) return { name: 'review', sectionId: parts[1] }
  if (parts[0] === 'mix') return { name: 'mix' }
  if (parts[0] === 'articles') return { name: 'articles' }
  if (parts[0] === 'article' && parts[1]) {
    return parts[2]
      ? { name: 'article', articleId: parts[1], anchor: parts[2] }
      : { name: 'article', articleId: parts[1] }
  }
  return { name: 'home' }
}

export function href(route: Route): string {
  switch (route.name) {
    case 'quiz':
      return `#/quiz/${route.sectionId}`
    case 'review':
      return `#/review/${route.sectionId}`
    case 'mix':
      return '#/mix'
    case 'articles':
      return '#/articles'
    case 'article':
      return `#/article/${route.articleId}${route.anchor ? `/${encodeURIComponent(route.anchor)}` : ''}`
    default:
      return '#/'
  }
}

/** Turns a question's `article` field into a link target. */
export function articleLink(article: string): { href: string; external: boolean } {
  if (/^https?:\/\//.test(article)) return { href: article, external: true }
  const [articleId, anchor] = article.split('#')
  return { href: href({ name: 'article', articleId, anchor }), external: false }
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash)
}
