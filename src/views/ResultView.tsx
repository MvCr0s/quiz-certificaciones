import { useEffect, useState } from 'react'
import { Header, Loading, Stat } from '../components/ui'
import { href, navigate } from '../router'
import { correctAnswer } from '../lib/parser'
import { formatPercent, sessionFromQuestions, sessionScore } from '../lib/quiz'
import { getBank, getSession, saveSession } from '../lib/storage'
import type { Bank, Question, Session } from '../lib/types'

export default function ResultView({ id }: { id: string }) {
  const [bank, setBank] = useState<Bank | null>(null)
  const [session, setSession] = useState<Session | null>(null)

  useEffect(() => {
    Promise.all([getBank(id), getSession(id)]).then(([b, s]) => {
      if (!b || !s?.finishedAt) return navigate({ name: 'bank', id }, true)
      setBank(b)
      setSession(s)
    })
  }, [id])

  if (!bank || !session) return <Loading />

  const score = sessionScore(session)
  const byId = new Map(bank.questions.map((q) => [q.id, q]))
  const wrong = session.items
    .map((it, i) => ({ q: byId.get(it.qid), a: session.answers[i] }))
    .filter((x): x is { q: Question; a: NonNullable<typeof x.a> } => !!x.q && !!x.a && !x.a.correct)
  const needed = Math.ceil((score.total * session.passPercent) / 100)

  async function retryWrong() {
    const s = sessionFromQuestions(bank!, wrong.map((w) => w.q))
    s.passPercent = session!.passPercent
    s.answerSource = session!.answerSource
    await saveSession(s)
    navigate({ name: 'quiz', id })
  }

  const optText = (q: Question, keys: string[]) =>
    keys.map((k) => q.options.find((o) => o.key === k)?.text ?? k).join(' · ')

  return (
    <>
      <Header title="Resultado" back={href({ name: 'bank', id })} />

      <div
        className={`mb-4 rounded-3xl p-8 text-center ${
          score.passed
            ? 'bg-gradient-to-br from-emerald-500 to-emerald-700 text-white'
            : 'bg-gradient-to-br from-red-500 to-red-700 text-white'
        }`}
      >
        <div className="text-6xl font-extrabold tabular-nums">{formatPercent(Math.round(score.percent * 10) / 10)}</div>
        <div className="mt-2 text-2xl font-bold tracking-wide">{score.passed ? 'APROBADO' : 'SUSPENSO'}</div>
        <div className="mt-1 text-sm opacity-90">
          Necesitabas un {session.passPercent}% ({needed} de {score.total})
        </div>
      </div>

      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat label="Aciertos" value={score.correct} tone="good" />
        <Stat label="Fallos" value={score.total - score.correct} tone="bad" />
        <Stat label="Total" value={score.total} />
      </div>

      <div className="mb-8 flex flex-col gap-3 sm:flex-row">
        {wrong.length > 0 && (
          <button className="btn-primary flex-1" onClick={retryWrong}>
            Repetir las {wrong.length} falladas
          </button>
        )}
        <a className="btn-secondary flex-1" href={href({ name: 'bank', id })}>
          Nuevo intento
        </a>
      </div>

      {wrong.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Preguntas falladas</h2>
          <ul className="space-y-3">
            {wrong.map(({ q, a }) => (
              <li key={q.id} className="card p-4 text-sm">
                <p className="mb-3 leading-relaxed">
                  <span className="mr-1 text-xs text-slate-400">
                    {q.topic ? `T${q.topic} ` : ''}#{q.number}
                  </span>
                  {q.text.replace(/\s*\n\s*/g, ' ')}
                </p>
                <p className="mb-1 text-red-700 dark:text-red-400">
                  <span className="font-semibold">Tu respuesta:</span> {optText(q, a.selected)}
                </p>
                <p className="text-emerald-700 dark:text-emerald-400">
                  <span className="font-semibold">Correcta:</span> {optText(q, correctAnswer(q, session.answerSource))}
                </p>
                {q.explanation && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-medium text-slate-500">Ver explicación</summary>
                    <p className="mt-1 text-slate-600 dark:text-slate-400">{q.explanation}</p>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
