import { parse } from 'yaml'
import type { Section } from './types'

const files = import.meta.glob<string>('../data/sections/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export function parseSection(source: string, file = '<inline>'): Section {
  const data = parse(source) as Section
  if (!data || typeof data !== 'object' || !Array.isArray(data.questions)) {
    throw new Error(`Invalid section file: ${file}`)
  }
  return data
}

export const sections: Section[] = Object.entries(files)
  .map(([file, source]) => parseSection(source, file))
  .sort((a, b) => a.order - b.order)

export function findSection(id: string): Section | undefined {
  return sections.find((s) => s.id === id)
}
