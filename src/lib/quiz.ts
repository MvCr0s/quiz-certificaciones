import { correctAnswer } from './parser'
import type { AttemptSummary, Bank, Question, Session, SessionItem } from './types'

/** Mezcla Fisher–Yates con aleatoriedad criptográfica cuando está disponible. */
export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function randomInt(max: number): number {
  if (globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1)
    globalThis.crypto.getRandomValues(buf)
    return buf[0] % max
  }
  return Math.floor(Math.random() * max)
}

export function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** Letra que se muestra para la posición i (A, B, C…). */
export const displayLetter = (i: number) => String.fromCharCode(65 + i)

/** Preguntas cuya última respuesta fue incorrecta. */
export function failedQuestions(bank: Bank): Question[] {
  return bank.questions.filter((q) => bank.stats[q.id] && !bank.stats[q.id].lastCorrect)
}

export function buildSession(bank: Bank): Session {
  const { settings } = bank
  let pool = settings.onlyFailed ? failedQuestions(bank) : bank.questions
  if (pool.length === 0) pool = bank.questions
  pool = shuffle(pool)
  if (settings.count !== 'all') pool = pool.slice(0, Math.max(1, settings.count))
  return sessionFromQuestions(bank, pool)
}

/** Crea un cuestionario con preguntas concretas (p. ej. repetir las falladas). */
export function sessionFromQuestions(bank: Bank, questions: Question[]): Session {
  const { settings } = bank
  const pool = shuffle(questions)
  const items: SessionItem[] = pool.map((q) => {
    let order = shuffle(q.options.map((o) => o.key))
    // Evita que la correcta caiga en la misma posición que en el PDF (cuando hay alternativa)
    const correct = correctAnswer(q, settings.answerSource)
    if (order.length > 2 && correct.length === 1) {
      for (let tries = 0; tries < 3 && order.indexOf(correct[0]) === q.options.findIndex((o) => o.key === correct[0]); tries++) {
        order = shuffle(order)
      }
    }
    return { qid: q.id, optionOrder: order }
  })

  return {
    id: uid(),
    bankId: bank.id,
    startedAt: Date.now(),
    passPercent: settings.passPercent,
    answerSource: settings.answerSource,
    items,
    answers: {},
    current: 0,
  }
}

export function isCorrect(selected: string[], correct: string[]): boolean {
  if (selected.length !== correct.length) return false
  const s = new Set(selected)
  return correct.every((c) => s.has(c))
}

export function sessionScore(session: Session) {
  const answered = Object.values(session.answers)
  const correct = answered.filter((a) => a.correct).length
  const total = session.items.length
  const percent = total ? (correct / total) * 100 : 0
  return { correct, answered: answered.length, total, percent, passed: percent >= session.passPercent }
}

export function summarize(session: Session): AttemptSummary {
  const s = sessionScore(session)
  return {
    id: session.id,
    bankId: session.bankId,
    date: session.finishedAt ?? Date.now(),
    total: s.total,
    correct: s.correct,
    percent: s.percent,
    passPercent: session.passPercent,
    passed: s.passed,
  }
}

export function formatPercent(p: number): string {
  return `${Number.isInteger(p) ? p : p.toFixed(1)}%`
}
