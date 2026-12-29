let theme: 'auto' | 'light' | 'dark' = 'auto'

/** Bootstrap 5.3 color modes: data-bs-theme follows the OS, unless Koko shows the app and has its own setting. */
export function applyColorScheme(next = theme, root: HTMLElement = document.documentElement) {
  theme = next
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
  const mode = theme === 'auto' ? (dark ? 'dark' : 'light') : theme
  root.setAttribute('data-bs-theme', mode)
  root.style.colorScheme = mode
}

export function syncColorScheme() {
  applyColorScheme()
  window
    .matchMedia?.('(prefers-color-scheme: dark)')
    .addEventListener?.('change', () => applyColorScheme())
}
