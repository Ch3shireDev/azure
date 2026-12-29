import { inKoko, KOKO_THEME_KEY } from './koko'

function forced(): string | null {
  if (!inKoko) return null
  try {
    const theme = localStorage.getItem(KOKO_THEME_KEY)
    return theme === 'light' || theme === 'dark' ? theme : null
  } catch {
    return null
  }
}

/** Bootstrap 5.3 color modes: data-bs-theme follows Koko's setting (when embedded) or the OS prefers-color-scheme. */
export function syncColorScheme(root: HTMLElement = document.documentElement): () => void {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  const apply = () => root.setAttribute('data-bs-theme', forced() ?? (mq?.matches ? 'dark' : 'light'))
  apply()
  mq?.addEventListener?.('change', apply)
  return () => mq?.removeEventListener?.('change', apply)
}
