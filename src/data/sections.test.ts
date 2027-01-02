import { describe, expect, it } from 'vitest'
import { sections } from '../lib/data'
import { domains } from '../lib/domains'
import { articles, findArticle, headingSlugs } from '../lib/articles'
import { DIFFICULTIES } from '../lib/types'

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

  it.each(sections.map((s) => [s.id, s] as const))('%s has at least 20 well-formed questions', (_, s) => {
    expect(s.title.trim()).not.toBe('')
    expect(s.summary.trim()).not.toBe('')
    expect(s.questions.length).toBeGreaterThanOrEqual(20)
    for (const q of s.questions) {
      expect(q.question.trim().length).toBeGreaterThan(20)
      expect(q.explanation.trim().length).toBeGreaterThan(100)
      if (q.slots) continue
      expect(q.answers, q.id).toHaveLength(4)
      expect(q.answers.filter((a) => a.correct === true).length, q.id).toBe(q.kind === 'multiple' ? 2 : 1)
      expect(new Set(q.answers.map((a) => a.id)).size).toBe(4)
      expect(new Set(q.answers.map((a) => a.text.trim())).size).toBe(4)
      for (const a of q.answers) {
        expect(a.text.trim()).not.toBe('')
        expect(a.why.trim().length, `${q.id}/${a.id} needs a real explanation`).toBeGreaterThan(40)
      }
    }
  })

  it('has slots that can be filled, and explains every one of them', () => {
    for (const q of questions.filter((q) => q.slots || !['single', 'multiple'].includes(q.kind ?? 'single'))) {
      expect(q.slots!.length, q.id).toBeGreaterThanOrEqual(2)
      expect(new Set(q.slots!.map((s) => s.label)).size, q.id).toBe(q.slots!.length)
      const numbers = [...(q.template ?? '').matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]))
      if (q.template) expect(numbers, q.id).toEqual(q.slots!.map((_, i) => i + 1))
      for (const s of q.slots!) {
        const choices = s.options ?? q.tokens!
        expect(choices, `${q.id}: ${s.label}`).toContain(s.answer)
        expect(new Set(choices).size, q.id).toBe(choices.length)
        expect(s.why.trim().length, `${q.id}: ${s.label} needs a real explanation`).toBeGreaterThan(40)
        expect(s.label + s.answer, q.id).not.toContain('[^](')
      }
      for (const s of q.extra ?? []) expect(s.why.trim().length, q.id).toBeGreaterThan(40)
    }
  })

  it.each(sections.map((s) => [s.id, s] as const))('%s mixes easy, medium and hard', (_, s) => {
    for (const q of s.questions) expect(DIFFICULTIES, q.id).toContain(q.difficulty)
    for (const d of DIFFICULTIES) {
      expect(s.questions.filter((q) => q.difficulty === d).length, `${s.id}: ${d}`).toBeGreaterThanOrEqual(4)
    }
  })

  it('links every question to an article section and external docs', () => {
    const slugCache = new Map<string, string[]>()
    for (const q of questions) {
      expect(q.docs, `${q.id}: docs must be an https URL`).toMatch(/^https:\/\/[^\s]+$/)
      const [id, anchor] = q.article.split('#')
      const article = findArticle(id)
      expect(article, `${q.id}: unknown article ${id}`).toBeDefined()
      if (!slugCache.has(id)) slugCache.set(id, headingSlugs(article!.body))
      expect(slugCache.get(id), `${q.id}: no heading #${anchor} in ${id}`).toContain(anchor)
    }
  })

  it('backs every explanation and article with citations, and keeps them out of questions and answers', () => {
    const cite = /\[\^\]\(https:\/\/[^\s)]+\)/
    for (const q of questions) {
      expect(q.explanation, `${q.id}: explanation has no citation`).toMatch(cite)
      for (const t of [q.question, ...q.answers.map((a) => a.text)]) expect(t, q.id).not.toContain('[^](')
    }
    for (const a of articles) expect(a.body, `${a.id}: article has no citation`).toMatch(cite)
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
  const single = questions.filter((q) => (q.kind ?? 'single') === 'single')
  const stats = single.map((q) => {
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

  it('keeps correct answers about as long as wrong ones where there are several', () => {
    const mean = (all: string[]) => all.reduce((sum, t) => sum + len(t), 0) / all.length
    for (const q of questions.filter((q) => q.kind === 'multiple')) {
      const [right, wrong] = [true, false].map((c) => mean(q.answers.filter((a) => Boolean(a.correct) === c).map((a) => a.text)))
      expect(right / wrong, q.id).toBeLessThanOrEqual(1.3)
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
    for (const q of single) {
      const id = q.answers.find((a) => a.correct)!.id
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    // Roughly a quarter each: no letter below 20% of the questions.
    for (const id of ['a', 'b', 'c', 'd']) {
      expect(counts.get(id) ?? 0).toBeGreaterThanOrEqual(Math.floor(single.length * 0.2))
    }
  })
})
