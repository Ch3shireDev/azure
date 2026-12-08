import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'quiz'; sectionId: string }
  | { name: 'review'; sectionId: string }
  | { name: 'mix' }

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  if (parts[0] === 'quiz' && parts[1]) return { name: 'quiz', sectionId: parts[1] }
  if (parts[0] === 'review' && parts[1]) return { name: 'review', sectionId: parts[1] }
  if (parts[0] === 'mix') return { name: 'mix' }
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
    default:
      return '#/'
  }
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash)
}
