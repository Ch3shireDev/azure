import { kokoState } from './koko'

/** Bootstrap 5.3 color modes: data-bs-theme follows Koko's setting, or the OS when Koko leaves it on auto. */
export function applyColorScheme(root: HTMLElement = document.documentElement) {
  const theme = kokoState()?.theme ?? 'auto'
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
  root.setAttribute('data-bs-theme', theme === 'auto' ? (dark ? 'dark' : 'light') : theme)
}

export function syncColorScheme() {
  applyColorScheme()
  window
    .matchMedia?.('(prefers-color-scheme: dark)')
    .addEventListener?.('change', () => applyColorScheme())
}
