import type { Attempt } from './progress'
import type { Question } from './types'

/** A response is a list of answer ids, or, for questions with slots, the value of every slot ('' = empty). */
export const emptyResponse = (q: Question): string[] => q.slots?.map(() => '') ?? []

export const responseOf = (a: Attempt): string[] => a.response ?? (a.chosenId ? [a.chosenId] : [])

export const correctIds = (q: Question) => q.answers.filter((a) => a.correct).map((a) => a.id)

export const isComplete = (q: Question, response: string[]) =>
  q.slots ? response.every(Boolean) : response.length === correctIds(q).length

export const rightParts = (q: Question, response: string[]) =>
  q.slots?.filter((s, i) => s.answer === response[i]).length ?? 0

/** All or nothing: a half-right answer comes back in the reviews. */
export const isCorrect = (q: Question, response: string[]) =>
  q.slots
    ? rightParts(q, response) === q.slots.length
    : isComplete(q, response) && correctIds(q).every((id) => response.includes(id))

const NUMBERS = ['zero', 'one', 'two', 'three']

/** How to answer, for everything except the usual "choose one". */
export function hint(q: Question): string | undefined {
  switch (q.kind) {
    case 'multiple':
      return `Choose ${NUMBERS[correctIds(q).length]} answers.`
    case 'dropdown':
      return 'Choose a value from every list.'
    case 'yesno':
      return 'Yes or No? Decide for each statement.'
    case 'drag':
      return 'Drag the values into place, or just tap them. A value may be used more than once or not at all.'
    case 'order':
      return q.extra?.length
        ? 'Experimental: drag or tap the steps into the right order. Not every step is needed.'
        : 'Experimental: drag or tap the steps into the right order.'
  }
}

/** The template with the chosen values in it. Empty slots show their number. */
export const fill = (q: Question, response: string[]) =>
  (q.template ?? '').replace(/\{\{(\d+)\}\}/g, (_, n: string) => response[Number(n) - 1] || `[ ${n} ]`)

/** Values for a template are plain code; the others may contain Markdown. */
export const asMarkdown = (q: Question, value: string) =>
  q.template ? `\`\` ${value} \`\`` : value
