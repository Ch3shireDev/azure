import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import bash from 'highlight.js/lib/languages/bash'
import csharp from 'highlight.js/lib/languages/csharp'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import json from 'highlight.js/lib/languages/json'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import yaml from 'highlight.js/lib/languages/yaml'
import plaintext from 'highlight.js/lib/languages/plaintext'
import { kusto } from '../lib/kusto'

/**
 * Only the languages used in the quiz data. Adding a new fenced language to YAML?
 * Register it here (unknown languages just render without colors).
 */
const languages = { bash, csharp, dockerfile, json, python, sql, yaml, plaintext, kusto }
const aliases = { bash: ['sh', 'shell'], kusto: ['kql'], plaintext: ['text', 'txt'] }
const rehypePlugins = [[rehypeHighlight, { languages, aliases }]] as never

interface Props {
  children: string
  className?: string
}

export function Markdown({ children, className }: Props) {
  return (
    <div className={['md', className].filter(Boolean).join(' ')}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={rehypePlugins}>
        {children}
      </ReactMarkdown>
    </div>
  )
}
