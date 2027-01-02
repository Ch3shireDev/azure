import { parse } from 'yaml'
import { DIFFICULTIES, type Question, type Section } from './types'

const files = import.meta.glob<string>('../data/sections/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const byText = new Intl.Collator('en', { numeric: true }).compare

/** Gives every kind of question the same shape: answers to choose, or slots to fill. */
function prepare(q: Question): Question {
  if (q.steps) {
    return {
      ...q,
      answers: [],
      slots: q.steps.map((s, i) => ({ label: `Step ${i + 1}`, answer: s.text, why: s.why })),
      tokens: [...q.steps, ...(q.extra ?? [])].map((s) => s.text),
    }
  }
  return {
    ...q,
    answers: q.answers ?? [],
    slots: q.slots?.map((s) => ({
      ...s,
      // Sorted, so that the place on the list says nothing about the answer.
      options: q.kind === 'yesno' ? ['Yes', 'No'] : s.options && [...s.options].sort(byText),
    })),
  }
}

export function parseSection(source: string, file = '<inline>'): Section {
  const data = parse(source) as Section
  if (!data || typeof data !== 'object' || !Array.isArray(data.questions)) {
    throw new Error(`Invalid section file: ${file}`)
  }
  // Easy first, hard last; stable within a level (Array.prototype.sort is stable).
  const rank = (d: string) => DIFFICULTIES.indexOf(d as (typeof DIFFICULTIES)[number])
  data.questions = data.questions
    .map(prepare).sort((a, b) => rank(a.difficulty) - rank(b.difficulty))
  return data
}

export const sections: Section[] = Object.entries(files)
  .map(([file, source]) => parseSection(source, file))
  .sort((a, b) => a.order - b.order)

export function findSection(id: string): Section | undefined {
  return sections.find((s) => s.id === id)
}
