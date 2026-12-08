const KEY = 'ai200-quiz-progress-v1'

export interface SectionResult {
  correct: number
  total: number
  at: string
}

export type Progress = Record<string, SectionResult>

export function loadProgress(): Progress {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Progress
  } catch {
    return {}
  }
}

export function saveResult(sectionId: string, result: SectionResult): Progress {
  const progress = { ...loadProgress(), [sectionId]: result }
  try {
    localStorage.setItem(KEY, JSON.stringify(progress))
  } catch {
    // private mode or quota exceeded: the result just stays in memory
  }
  return progress
}
