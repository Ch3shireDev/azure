import { parse } from 'yaml'
import { DIFFICULTIES, type Section } from './types'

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
  // Easy first, hard last; stable within a level (Array.prototype.sort is stable).
  const rank = (d: string) => DIFFICULTIES.indexOf(d as (typeof DIFFICULTIES)[number])
  data.questions = [...data.questions].sort((a, b) => rank(a.difficulty) - rank(b.difficulty))
  return data
}

export const sections: Section[] = Object.entries(files)
  .map(([file, source]) => parseSection(source, file))
  .sort((a, b) => a.order - b.order)

export function findSection(id: string): Section | undefined {
  return sections.find((s) => s.id === id)
}
