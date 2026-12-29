import { useSyncExternalStore } from 'react'
import type { Difficulty, Question, Section } from './types'

/**
 * Points, level, day streak, chests and spaced repetition live in Koko (koko.edu.pl), under Koko's rules.
 * Another origin means other storage, so a hidden iframe (Koko's azure-most.html) counts and saves the answers.
 * Its side of the protocol is src/azure.ts in the koko.edu.pl repo.
 */
export const KOKO = import.meta.env.VITE_KOKO ?? 'https://koko.edu.pl'

export interface Card {
  /** 0 = last answer was wrong; each correct answer on its due day adds 1. */
  box: number
  /** Day number of the next review. */
  due: number
}

export interface KokoState {
  level: number
  xp: number
  /** xp at the start of this level and of the next one. */
  from: number
  to: number
  points: number
  streak: number
  chests: number
  theme: 'auto' | 'light' | 'dark'
  today: number
  cards: Record<string, Card>
}

export interface Reward {
  points: number
  times: number
  levelUp: boolean
}

type Message =
  | { type: 'state' }
  | { type: 'answer'; question: string; topic: string; level: number; hit: boolean; combo: number }
  | { type: 'finish'; correct: number; total: number; useful?: number }
  | { type: 'reset' }
type Queued = Message & { id: string }
interface Reply {
  id: string
  error?: boolean
  state?: KokoState
  reward?: number
  times?: number
  useful?: boolean
}

const STATE_KEY = 'ai200-koko-state-v1'
const OUTBOX_KEY = 'ai200-koko-outbox-v1'
const USEFUL_KEY = 'ai200-koko-useful-v1'
const TIMEOUT = 5000

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // private mode or quota exceeded
  }
}

// The last known state shows up at once, also when Koko cannot be reached.
let state = read<KokoState | null>(STATE_KEY, null)
const watchers = new Set<() => void>()
function watch(cb: () => void) {
  watchers.add(cb)
  return () => {
    watchers.delete(cb)
  }
}

export const kokoState = () => state
export const useKoko = () => useSyncExternalStore(watch, kokoState)

function setState(next: KokoState) {
  state = next
  write(STATE_KEY, next)
  watchers.forEach((cb) => cb())
}

let bridge: Window | null = null
const waiting = new Map<string, (reply: Reply | null) => void>()
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`

function ask(message: Queued): Promise<Reply | null> {
  if (!bridge) return Promise.resolve(null)
  return new Promise((resolve) => {
    const done = (reply: Reply | null) => {
      clearTimeout(timer)
      waiting.delete(message.id)
      resolve(reply)
    }
    const timer = setTimeout(() => done(null), TIMEOUT)
    waiting.set(message.id, done)
    bridge!.postMessage(message, KOKO)
  })
}

const rewards = new Map<string, (reward: Reward | null) => void>()

/** Sends queued messages in order. An unanswered one stays queued until the next attempt. */
async function deliver() {
  for (;;) {
    const [message] = read<Queued[]>(OUTBOX_KEY, [])
    if (!message) return
    const useful = read(USEFUL_KEY, 0)
    const reply = await ask(message.type === 'finish' ? { ...message, useful } : message)
    if (!reply) return
    write(OUTBOX_KEY, read<Queued[]>(OUTBOX_KEY, []).filter((m) => m.id !== message.id))
    if (message.type === 'finish') write(USEFUL_KEY, 0)
    if (reply.useful) write(USEFUL_KEY, useful + 1)
    const before = state?.level
    if (reply.state) setState(reply.state)
    rewards.get(message.id)?.(
      reply.reward === undefined
        ? null
        : {
            points: reply.reward,
            times: reply.times ?? 1,
            levelUp: before !== undefined && (state?.level ?? 0) > before,
          },
    )
    rewards.delete(message.id)
  }
}

let last: Promise<unknown> = Promise.resolve()
/** One delivery at a time, also across tabs, so that no answer counts twice. */
function flush() {
  const run = () => (navigator.locks ? navigator.locks.request('ai200-koko-outbox', deliver) : deliver())
  last = last.then(run, run)
  return last
}

function send(message: Message): Promise<Reward | null> {
  const id = newId()
  write(OUTBOX_KEY, [...read<Queued[]>(OUTBOX_KEY, []), { ...message, id }])
  return new Promise((resolve) => {
    rewards.set(id, resolve)
    void flush()
  })
}

async function pull() {
  await flush()
  const reply = await ask({ type: 'state', id: newId() })
  if (reply?.state) setState(reply.state)
}

export function connectKoko() {
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.origin !== KOKO || e.source !== frame.contentWindow) return
    if (e.data?.koko === 'ready') {
      bridge = frame.contentWindow
      void pull()
    } else if (typeof e.data?.id === 'string') waiting.get(e.data.id)?.(e.data as Reply)
  })
  const frame = document.createElement('iframe')
  frame.hidden = true
  frame.title = 'Koko'
  frame.src = `${KOKO}/azure-most.html`
  document.body.append(frame)
  // Points may have been spent or earned in Koko in the meantime. A bridge that failed to load gets another try.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && bridge) void pull()
  })
  window.addEventListener('online', () => {
    if (bridge) void pull()
    else frame.src = `${KOKO}/azure-most.html`
  })
}

const cardId = (question: Question) => `azure/${question.id}`
const LEVELS: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 }

export function sendAnswer(section: string, question: Question, hit: boolean, combo: number) {
  return send({
    type: 'answer',
    question: cardId(question),
    topic: `azure/${section}`,
    level: LEVELS[question.difficulty],
    hit,
    combo,
  })
}
export const sendFinish = (correct: number, total: number) => send({ type: 'finish', correct, total })
export const sendReset = () => send({ type: 'reset' })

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
