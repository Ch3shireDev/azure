import { useSyncExternalStore } from 'react'
import { applyColorScheme } from './theme'
import type { Difficulty, Question, Section } from './types'

/**
 * Koko (koko.edu.pl) shows this app as a module inside its own screen: an iframe with /?koko under Koko's own bars.
 * There the points, level, combo, day streak, chests and spaced repetition are Koko's. This app sends the answers
 * and says what the bars should show. The other side is src/AzureScreen.tsx and src/azure.ts in the koko.edu.pl repo.
 * Opened directly, the app never talks to Koko and keeps its own score (score.ts).
 */
export const KOKO = import.meta.env.VITE_KOKO ?? 'https://koko.edu.pl'

export const inKoko = () => window.parent !== window && new URLSearchParams(location.search).has('koko')

export interface Card {
  /** 0 = last answer was wrong; each correct answer on its due day adds 1. */
  box: number
  /** Day number of the next review. */
  due: number
}

export interface KokoState {
  theme: 'auto' | 'light' | 'dark'
  today: number
  cards: Record<string, Card>
}

export interface Reward {
  points: number
  times: number
}

/** What Koko's lesson bar shows. */
export interface Lesson {
  value: number
  max: number
  /** Correct answers in a row. */
  combo: number
  /** The question on screen has just been answered correctly. */
  hit: boolean
  points: number
}

type Message =
  | { type: 'state' }
  | { type: 'answer'; question: string; topic: string; level: number; hit: boolean; combo: number }
  | { type: 'finish'; correct: number; total: number; useful: number }
  | { type: 'reset' }
interface Reply {
  id: string
  state?: KokoState
  colors?: Record<string, string>
  reward?: number
  times?: number
  useful?: boolean
}

/** Answers since the last finished quiz that taught something. Koko gives a chest only when there are any. */
const USEFUL_KEY = 'ai200-koko-useful-v1'
const TIMEOUT = 5000

let state: KokoState | null = null
const watchers = new Set<() => void>()
function watch(cb: () => void) {
  watchers.add(cb)
  return () => {
    watchers.delete(cb)
  }
}

/** Null when the app runs on its own. */
export const kokoState = () => (inKoko() ? state : null)
export const useKoko = () => useSyncExternalStore(watch, kokoState)

const waiting = new Map<string, (reply: Reply | null) => void>()

async function ask(message: Message): Promise<Reply | null> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const reply = await new Promise<Reply | null>((resolve) => {
    waiting.set(id, resolve)
    setTimeout(() => resolve(null), TIMEOUT)
    window.parent.postMessage({ ...message, id }, KOKO)
  })
  waiting.delete(id)
  // Koko's colors under Koko's names; koko.css maps them to Bootstrap.
  for (const [name, value] of Object.entries(reply?.colors ?? {})) {
    document.documentElement.style.setProperty(name, value)
  }
  if (reply?.state) {
    state = reply.state
    applyColorScheme(state.theme)
    watchers.forEach((cb) => cb())
  }
  return reply
}

/** Resolves once Koko has answered, so that the first screen already has its colors and review cards. */
export async function connectKoko() {
  document.documentElement.dataset.koko = ''
  window.addEventListener('message', ({ origin, source, data }: MessageEvent) => {
    if (origin !== KOKO || source !== window.parent) return
    if (typeof data?.go === 'string') location.hash = data.go
    else waiting.get(data?.id)?.(data as Reply)
  })
  // Other sites do not open inside a frame.
  document.addEventListener(
    'click',
    (e) => {
      const link = (e.target as Element).closest?.('a')
      if (link && link.origin !== location.origin) link.target = '_blank'
    },
    true,
  )
  await ask({ type: 'state' })
}

const tell = (message: object) => {
  if (inKoko()) window.parent.postMessage(message, KOKO)
}
/** Names the screen for Koko's header and address. */
export const showView = (hash: string, title: string, home: boolean) =>
  tell({ type: 'view', hash, title, home })
/** Swaps Koko's header for its lesson bar, or back when there is no lesson. */
export const showLesson = (lesson: Lesson | null) => tell({ type: 'lesson', lesson })

const cardId = (question: Question) => `azure/${question.id}`
const LEVELS: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 }

let lastAnswer: Promise<unknown> = Promise.resolve()
const readUseful = () => Number(localStorage.getItem(USEFUL_KEY)) || 0

async function answer(
  section: string,
  question: Question,
  hit: boolean,
  combo: number,
): Promise<Reward | null> {
  const reply = await ask({
    type: 'answer',
    question: cardId(question),
    topic: `azure/${section}`,
    level: LEVELS[question.difficulty],
    hit,
    combo,
  })
  if (reply?.useful) localStorage.setItem(USEFUL_KEY, String(readUseful() + 1))
  return reply?.reward === undefined ? null : { points: reply.reward, times: reply.times ?? 1 }
}

export function sendAnswer(...args: Parameters<typeof answer>) {
  const reward = answer(...args)
  lastAnswer = reward
  return reward
}

export async function sendFinish(correct: number, total: number) {
  await lastAnswer // it may still add to the useful ones
  void ask({ type: 'finish', correct, total, useful: readUseful() })
  localStorage.removeItem(USEFUL_KEY)
}
export const sendReset = () => ask({ type: 'reset' })

export function isDue(question: Question, koko: KokoState | null) {
  const card = koko?.cards[cardId(question)]
  return Boolean(card && koko && card.due <= koko.today)
}

/** Due reviews first, then new questions, then those already known. */
export function rank(question: Question, koko: KokoState | null) {
  if (isDue(question, koko)) return 0
  return koko?.cards[cardId(question)] ? 2 : 1
}

export const MEDALS = ['', '🥉', '🥈', '🥇']

/** Known questions and Koko's medal: 80% of the section answered well once, twice or three times on schedule. */
export function mastery(section: Section, koko: KokoState | null) {
  const count = (box: number) =>
    section.questions.filter((q) => (koko?.cards[cardId(q)]?.box ?? 0) >= box).length
  const need = Math.ceil(section.questions.length * 0.8)
  let medal = 0
  while (medal < 3 && count(medal + 1) >= need) medal++
  return { known: count(1), medal }
}
