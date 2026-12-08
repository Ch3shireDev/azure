import { describe, expect, it } from 'vitest'
import { sections } from '../lib/data'
import { domains } from '../lib/domains'

const questions = sections.flatMap((s) => s.questions)

describe('quiz data (YAML)', () => {
  it('has 15 sections with unique ids and consecutive order', () => {
    expect(sections).toHaveLength(15)
    expect(new Set(sections.map((s) => s.id)).size).toBe(15)
    expect(sections.map((s) => s.order)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1))
  })

  it('assigns every section to a known domain, and every domain has sections', () => {
    const ids = domains.map((d) => d.id)
    for (const s of sections) expect(ids).toContain(s.domain)
    for (const d of domains) expect(sections.some((s) => s.domain === d.id)).toBe(true)
  })

  it.each(sections.map((s) => [s.id, s] as const))('%s has 3 well-formed questions', (_, s) => {
    expect(s.title.trim()).not.toBe('')
    expect(s.summary.trim()).not.toBe('')
    expect(s.questions).toHaveLength(3)
    for (const q of s.questions) {
      expect(q.question.trim().length).toBeGreaterThan(20)
      expect(q.explanation.trim().length).toBeGreaterThan(100)
      expect(q.answers).toHaveLength(4)
      expect(q.answers.filter((a) => a.correct === true)).toHaveLength(1)
      expect(new Set(q.answers.map((a) => a.id)).size).toBe(4)
      expect(new Set(q.answers.map((a) => a.text.trim())).size).toBe(4)
      for (const a of q.answers) {
        expect(a.text.trim()).not.toBe('')
        expect(a.why.trim().length, `${q.id}/${a.id} needs a real explanation`).toBeGreaterThan(40)
      }
    }
  })

  it('uses globally unique question ids', () => {
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length)
  })

  it('keeps fenced code blocks balanced', () => {
    for (const q of questions) {
      const texts = [q.question, q.explanation, ...q.answers.flatMap((a) => [a.text, a.why])]
      for (const t of texts) {
        expect((t.match(/```/g) ?? []).length % 2, `${q.id}: unbalanced fence`).toBe(0)
      }
    }
  })
})

/**
 * "Pick the longest answer" is a classic exam-taking trick. Make sure it does not work here.
 */
describe('answer length bias', () => {
  const len = (s: string) => s.trim().length
  const stats = questions.map((q) => {
    const correct = q.answers.find((a) => a.correct)!
    const others = q.answers.filter((a) => !a.correct).map((a) => len(a.text))
    const mean = others.reduce((a, b) => a + b, 0) / others.length
    return {
      id: q.id,
      ratio: len(correct.text) / mean,
      longest: len(correct.text) > Math.max(...others),
      shortest: len(correct.text) < Math.min(...others),
    }
  })

  it('never makes the correct answer much longer than the distractors', () => {
    for (const s of stats) {
      expect(s.ratio, `${s.id}: correct answer is ${s.ratio.toFixed(2)}× the average distractor`).toBeLessThanOrEqual(1.3)
    }
  })

  it('does not make the correct answer the strictly longest one too often', () => {
    const share = stats.filter((s) => s.longest).length / stats.length
    // With 4 options a fair coin gives ~25%.
    expect(share).toBeLessThanOrEqual(0.35)
  })

  it('does not swing the other way and make it the shortest too often', () => {
    const share = stats.filter((s) => s.shortest).length / stats.length
    expect(share).toBeLessThanOrEqual(0.35)
  })

  it('spreads the correct answer across a–d in the source files', () => {
    const counts = new Map<string, number>()
    for (const q of questions) {
      const id = q.answers.find((a) => a.correct)!.id
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    for (const id of ['a', 'b', 'c', 'd']) expect(counts.get(id) ?? 0).toBeGreaterThanOrEqual(5)
  })
})
