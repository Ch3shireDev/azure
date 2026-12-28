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

export interface Question {
  id: string
  difficulty: Difficulty
  /** In-app article section about the topic: `<article-id>#<heading-slug>`. */
  article: string
  /** External documentation (https URL, usually Microsoft Learn), shown in the explanation. */
  docs: string
  question: string
  answers: Answer[]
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
