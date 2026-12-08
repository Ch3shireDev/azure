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

export interface Question {
  id: string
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
