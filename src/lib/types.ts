export interface Option {
  key: string // letra original en el PDF (A, B, C…)
  text: string
}

export interface Question {
  id: string
  number: number
  topic?: number // solo si el PDF tiene varios temas con numeración propia
  text: string
  options: Option[]
  suggested: string[] // "Suggested Answer"
  mostVoted: string[] // opciones marcadas "Most Voted"
  multi: boolean
  explanation?: string
}

export interface SkippedQuestion {
  number: number
  reason: string
  preview: string
}

export type AnswerSource = 'suggested' | 'voted'

export interface BankSettings {
  passPercent: number
  answerSource: AnswerSource
  count: number | 'all'
  onlyFailed: boolean
  showExplanation: boolean
}

export interface QuestionStat {
  seen: number
  wrong: number
  lastCorrect: boolean
}

export interface Bank {
  id: string
  name: string
  fileName: string
  createdAt: number
  questions: Question[]
  skipped: SkippedQuestion[]
  settings: BankSettings
  stats: Record<string, QuestionStat>
}

export interface SessionItem {
  qid: string
  optionOrder: string[] // claves originales en el orden mostrado
}

export interface SessionAnswer {
  selected: string[] // claves originales
  correct: boolean
}

export interface Session {
  id: string
  bankId: string
  startedAt: number
  finishedAt?: number
  passPercent: number
  answerSource: AnswerSource
  items: SessionItem[]
  answers: Record<number, SessionAnswer>
  current: number
}

export interface AttemptSummary {
  id: string
  bankId: string
  date: number
  total: number
  correct: number
  percent: number
  passPercent: number
  passed: boolean
}
