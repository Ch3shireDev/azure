export type DomainId = 'data' | 'containers' | 'integration' | 'security'

export interface Domain {
  id: DomainId
  title: string
  weight: string
}

export interface Answer {
  /** Stable answer id in YAML (a–d). Display order is shuffled. */
  id: string
  text: string
  correct?: boolean
  /** Why this answer is right or wrong. */
  why: string
}

export type Difficulty = 'easy' | 'medium' | 'hard'

export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard']

/**
 * How a question is answered. Without `kind` it has one correct answer out of four.
 * `multiple` has several correct answers, the others have slots to fill.
 */
export type Kind = 'single' | 'multiple' | 'dropdown' | 'drag' | 'yesno' | 'order'

export interface Slot {
  label: string
  /** The choices of a dropdown, or Yes and No. */
  options?: string[]
  answer: string
  why: string
}

export interface Step {
  text: string
  why: string
}

export interface Question {
  id: string
  kind?: Kind
  difficulty: Difficulty
  /** In-app article section about the topic: `<article-id>#<heading-slug>`. */
  article: string
  /** External documentation (https URL, usually Microsoft Learn), shown in the explanation. */
  docs: string
  question: string
  /** Empty when the question has slots. */
  answers: Answer[]
  /** For `dropdown`, `drag` and `yesno`; filled from `steps` for `order`. */
  slots?: Slot[]
  /** Markdown, usually code, where {{1}} is the value of the first slot. */
  template?: string
  /** What can be dragged; filled from `steps` and `extra` for `order`. */
  tokens?: string[]
  /** `order` only: the steps in the one correct order. */
  steps?: Step[]
  /** `order` only: steps that do not belong in the sequence. */
  extra?: Step[]
  /** Broader topic explanation shown in review mode. */
  explanation: string
}

export interface Section {
  id: string
  order: number
  domain: DomainId
  title: string
  summary: string
  questions: Question[]
}

export interface ArticleMeta {
  id: string
  title: string
  summary: string
  /** Section ids this article explains. */
  sections: string[]
}
