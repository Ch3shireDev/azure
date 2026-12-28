import { articleLink } from '../lib/route'

function siteName(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, '')
  return host === 'learn.microsoft.com' ? 'Microsoft Learn' : host
}

export function ArticleLink({ article, className = '' }: { article: string; className?: string }) {
  const { href, external } = articleLink(article)
  return (
    <a
      className={`btn btn-outline-primary ${className}`}
      href={href}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {external ? `Read on ${siteName(href)} ↗` : 'Read article'}
    </a>
  )
}
