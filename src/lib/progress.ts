import { EMPTY_SCORE, type Score } from './score'
import type { Difficulty } from './types'

const RESULTS_KEY = 'ai200-quiz-progress-v1'
const SESSION_PREFIX = 'ai200-quiz-session-v1:'
const SCORE_KEY = 'ai200-quiz-score-v1'
const DIFFICULTY_KEY = 'ai200-quiz-difficulty-v1'

export interface SectionResult {
  correct: number
  total: number
  at: string
}

export type Progress = Record<string, SectionResult>

/** An unfinished (or finished, not yet restarted) quiz run, saved after every answer. */
export interface QuizSession {
  questionIds: string[]
  orders: Record<string, string[]>
  index: number
  attempts: Attempt[]
}

export interface Attempt {
  questionId: string
  /** Chosen answer ids, or the value of every slot. */
  response?: string[]
  /** Runs saved before there were other kinds of questions have this instead. */
  chosenId?: string
  correct: boolean
  points?: number
  times?: number
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // private mode or quota exceeded: the state just stays in memory
  }
}

export function loadProgress(): Progress {
  return read<Progress>(RESULTS_KEY, {})
}

export function saveResult(key: string, result: SectionResult): Progress {
  const progress = { ...loadProgress(), [key]: result }
  write(RESULTS_KEY, progress)
  return progress
}

export function loadSession(key: string): QuizSession | null {
  return read<QuizSession | null>(SESSION_PREFIX + key, null)
}

export function saveSession(key: string, session: QuizSession) {
  write(SESSION_PREFIX + key, session)
}

export function clearSession(key: string) {
  try {
    localStorage.removeItem(SESSION_PREFIX + key)
  } catch {
    // ignore
  }
}

export function loadScore(fallback: Score = EMPTY_SCORE): Score {
  return read<Score>(SCORE_KEY, fallback)
}

export function saveScore(score: Score) {
  write(SCORE_KEY, score)
}

/** Wipes points, results and every saved quiz run. Keeps the difficulty preference. */
export function resetAllProgress() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key === RESULTS_KEY || key === SCORE_KEY || key.startsWith(SESSION_PREFIX)) {
        localStorage.removeItem(key)
      }
    }
  } catch {
    // ignore
  }
}

export type DifficultyFilter = Difficulty | 'all'

export function loadDifficulty(): DifficultyFilter {
  return read<DifficultyFilter>(DIFFICULTY_KEY, 'all')
}

export function saveDifficulty(value: DifficultyFilter) {
  write(DIFFICULTY_KEY, value)
}
