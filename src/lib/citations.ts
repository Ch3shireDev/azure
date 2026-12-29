interface Node {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: Node[]
}

/**
 * Rehype plugin: a link written as `[^](https://…)` is a citation. It becomes a small superscript
 * number, counted per Markdown block; citing the same URL again reuses its number.
 */
export function rehypeCitations() {
  return (tree: Node) => {
    const urls: string[] = []
    const walk = (node: Node) => {
      node.children = node.children?.map((child) => {
        const isCitation =
          child.tagName === 'a' && child.children?.length === 1 && child.children[0].value === '^'
        if (!isCitation) {
          walk(child)
          return child
        }
        const href = String(child.properties?.href)
        if (!urls.includes(href)) urls.push(href)
        const n = urls.indexOf(href) + 1
        return {
          type: 'element',
          tagName: 'sup',
          properties: { className: ['cite'] },
          children: [
            {
              ...child,
              properties: { href, target: '_blank', rel: 'noopener noreferrer', ariaLabel: `Source ${n}` },
              children: [{ type: 'text', value: String(n) }],
            },
          ],
        }
      })
    }
    walk(tree)
  }
}
