// Persistencia local en IndexedDB (no se envía nada a ningún servidor).
import { del, get, set } from 'idb-keyval'
import type { AttemptSummary, Bank, BankSettings, Session } from './types'

export interface BankMeta {
  id: string
  name: string
  fileName: string
  createdAt: number
  questionCount: number
}

const INDEX = 'banks'
const bankKey = (id: string) => `bank:${id}`
const sessionKey = (bankId: string) => `session:${bankId}`
const attemptsKey = (bankId: string) => `attempts:${bankId}`

export const DEFAULT_SETTINGS: BankSettings = {
  passPercent: 70,
  answerSource: 'voted',
  count: 'all',
  onlyFailed: false,
  showExplanation: true,
}

export async function listBanks(): Promise<BankMeta[]> {
  return (await get<BankMeta[]>(INDEX)) ?? []
}

export async function getBank(id: string): Promise<Bank | undefined> {
  return get<Bank>(bankKey(id))
}

export async function saveBank(bank: Bank): Promise<void> {
  await set(bankKey(bank.id), bank)
  const index = await listBanks()
  const meta: BankMeta = {
    id: bank.id,
    name: bank.name,
    fileName: bank.fileName,
    createdAt: bank.createdAt,
    questionCount: bank.questions.length,
  }
  const i = index.findIndex((b) => b.id === bank.id)
  if (i >= 0) index[i] = meta
  else index.unshift(meta)
  await set(INDEX, index)
}

export async function deleteBank(id: string): Promise<void> {
  await Promise.all([del(bankKey(id)), del(sessionKey(id)), del(attemptsKey(id))])
  await set(
    INDEX,
    (await listBanks()).filter((b) => b.id !== id),
  )
}

export async function getSession(bankId: string): Promise<Session | undefined> {
  return get<Session>(sessionKey(bankId))
}

export async function saveSession(session: Session): Promise<void> {
  await set(sessionKey(session.bankId), session)
}

export async function clearSession(bankId: string): Promise<void> {
  await del(sessionKey(bankId))
}

export async function getAttempts(bankId: string): Promise<AttemptSummary[]> {
  return (await get<AttemptSummary[]>(attemptsKey(bankId))) ?? []
}

export async function addAttempt(attempt: AttemptSummary): Promise<void> {
  const list = await getAttempts(attempt.bankId)
  if (!list.some((a) => a.id === attempt.id)) list.unshift(attempt)
  await set(attemptsKey(attempt.bankId), list)
}

// ---- Exportar / importar un banco como JSON (para pasarlo del PC al móvil) ----

export function exportBank(bank: Bank): Blob {
  const { stats: _stats, ...data } = bank
  return new Blob([JSON.stringify({ format: 'quiz-bank', version: 1, bank: data }, null, 2)], {
    type: 'application/json',
  })
}

export function parseBankFile(json: string): Omit<Bank, 'stats'> {
  const data = JSON.parse(json)
  const bank = data?.bank
  if (data?.format !== 'quiz-bank' || !bank || !Array.isArray(bank.questions)) {
    throw new Error('El archivo no es un banco de preguntas válido.')
  }
  return bank
}
