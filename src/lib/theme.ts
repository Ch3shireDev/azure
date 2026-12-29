/** Bootstrap 5.3 color modes: data-bs-theme follows the OS prefers-color-scheme. */
export function syncColorScheme(root: HTMLElement = document.documentElement): () => void {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  const apply = () => root.setAttribute('data-bs-theme', mq?.matches ? 'dark' : 'light')
  apply()
  mq?.addEventListener?.('change', apply)
  return () => mq?.removeEventListener?.('change', apply)
}
