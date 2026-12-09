import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loading, ProgressBar } from '../components/ui'
import { href, navigate } from '../router'
import { correctAnswer } from '../lib/parser'
import { displayLetter, isCorrect, sessionScore, summarize } from '../lib/quiz'
import { addAttempt, getBank, getSession, saveBank, saveSession } from '../lib/storage'
import type { Bank, Question, Session } from '../lib/types'

export default function QuizView({ id }: { id: string }) {
  const [bank, setBank] = useState<Bank | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [selected, setSelected] = useState<string[]>([])

  useEffect(() => {
    Promise.all([getBank(id), getSession(id)]).then(([b, s]) => {
      if (!b || !s) return navigate({ name: 'bank', id }, true)
      if (s.finishedAt) return navigate({ name: 'result', id }, true)
      setBank(b)
      setSession(s)
    })
  }, [id])

  const byId = useMemo(() => new Map(bank?.questions.map((q) => [q.id, q]) ?? []), [bank])

  const index = session?.current ?? 0
  const item = session?.items[index]
  const question: Question | undefined = item ? byId.get(item.qid) : undefined
  const answer = session?.answers[index]
  const source = session?.answerSource
  const correct = useMemo(() => (question && source ? correctAnswer(question, source) : []), [question, source])
  const needed = Math.max(1, correct.length)

  const submit = useCallback(
    async (keys: string[]) => {
      if (!session || !bank || !question || answer) return
      const ok = isCorrect(keys, correct)
      const nextSession: Session = { ...session, answers: { ...session.answers, [index]: { selected: keys, correct: ok } } }
      const prev = bank.stats[question.id]
      const nextBank: Bank = {
        ...bank,
        stats: {
          ...bank.stats,
          [question.id]: { seen: (prev?.seen ?? 0) + 1, wrong: (prev?.wrong ?? 0) + (ok ? 0 : 1), lastCorrect: ok },
        },
      }
      setSession(nextSession)
      setBank(nextBank)
      await Promise.all([saveSession(nextSession), saveBank(nextBank)])
    },
    [session, bank, question, answer, correct, index],
  )

  const finish = useCallback(
    async (s: Session) => {
      const done: Session = { ...s, finishedAt: Date.now() }
      await saveSession(done)
      await addAttempt(summarize(done))
      navigate({ name: 'result', id }, true)
    },
    [id],
  )

  const next = useCallback(async () => {
    if (!session || !answer) return
    setSelected([])
    const nextSession = { ...session, current: session.current + 1 }
    if (nextSession.current >= session.items.length) return finish(nextSession)
    setSession(nextSession)
    await saveSession(nextSession)
    window.scrollTo({ top: 0 })
  }, [session, answer, finish])

  const toggle = useCallback(
    (key: string) => {
      if (answer) return
      if (needed === 1) {
        submit([key])
        return
      }
      setSelected((sel) => (sel.includes(key) ? sel.filter((k) => k !== key) : sel.length < needed ? [...sel, key] : sel))
    },
    [answer, needed, submit],
  )

  // Atajos de teclado: 1-9 / A-H para elegir, Enter para comprobar/siguiente
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!item || e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toUpperCase()
      let pos = -1
      if (/^[1-9]$/.test(k)) pos = Number(k) - 1
      else if (/^[A-H]$/.test(k)) pos = k.charCodeAt(0) - 65
      if (pos >= 0 && pos < item.optionOrder.length) {
        toggle(item.optionOrder[pos])
      } else if (e.key === 'Enter') {
        if (answer) next()
        else if (selected.length === needed) submit(selected)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [item, answer, selected, needed, toggle, next, submit])

  if (!session || !bank) return <Loading />
  if (!item || !question) return <Loading text="Pregunta no encontrada" />

  const score = sessionScore(session)
  const total = session.items.length

  async function stopEarly() {
    if (!session) return
    const answered = Object.keys(session.answers).length
    if (answered === 0) {
      if (confirm('No has respondido ninguna pregunta. ¿Salir del cuestionario?')) navigate({ name: 'bank', id })
      return
    }
    if (!confirm(`¿Terminar ahora? Se calculará la nota con las ${answered} preguntas respondidas.`)) return
    await finish({ ...session, items: session.items.slice(0, answered) })
  }

  return (
    <div className="pb-24">
      {/* Barra superior */}
      <div className="mb-4 flex items-center gap-3">
        <a href={href({ name: 'bank', id })} className="btn-ghost -ml-2 px-2 py-2" aria-label="Salir (se guarda el progreso)">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2}>
            <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
          </svg>
        </a>
        <div className="flex-1">
          <ProgressBar value={((index + (answer ? 1 : 0)) / total) * 100} />
        </div>
        <span className="text-sm font-semibold tabular-nums">
          {index + 1}/{total}
        </span>
      </div>

      <div className="mb-3 flex items-center gap-3 text-xs text-slate-500">
        <span className="text-emerald-600 dark:text-emerald-400">✓ {score.correct}</span>
        <span className="text-red-600 dark:text-red-400">✗ {score.answered - score.correct}</span>
        <span className="flex-1" />
        <span>
          {question.topic ? `Tema ${question.topic} · ` : ''}Pregunta #{question.number} del PDF
        </span>
      </div>

      {/* Enunciado */}
      <div className="card mb-4 p-5">
        <p className="text-[1.05rem] leading-relaxed whitespace-pre-line">{tidy(question.text)}</p>
        {needed > 1 && (
          <p className="mt-3 inline-block rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            Elige {needed} respuestas
          </p>
        )}
      </div>

      {/* Opciones (en orden aleatorio) */}
      <ul className="space-y-2.5">
        {item.optionOrder.map((key, pos) => {
          const opt = question.options.find((o) => o.key === key)!
          const isSel = answer ? answer.selected.includes(key) : selected.includes(key)
          const isRight = correct.includes(key)
          let tone =
            'border-slate-200 bg-white hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500'
          let badge = 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          if (!answer && isSel) {
            tone = 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-500/30 dark:bg-indigo-950/40'
            badge = 'bg-indigo-600 text-white'
          }
          if (answer) {
            if (isRight) {
              tone = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40'
              badge = 'bg-emerald-600 text-white'
            } else if (isSel) {
              tone = 'border-red-500 bg-red-50 dark:bg-red-950/40'
              badge = 'bg-red-600 text-white'
            } else {
              tone = 'border-slate-200 bg-white opacity-60 dark:border-slate-800 dark:bg-slate-900'
            }
          }
          return (
            <li key={key}>
              <button
                onClick={() => toggle(key)}
                disabled={!!answer}
                className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition disabled:cursor-default ${tone}`}
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${badge}`}>
                  {answer && isRight ? '✓' : answer && isSel ? '✗' : displayLetter(pos)}
                </span>
                <span className="flex-1 pt-0.5 leading-snug">{opt.text}</span>
                {answer && (
                  <span className="shrink-0 pt-1 text-[10px] text-slate-400" title="Letra original en el PDF">
                    PDF {key}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>

      {/* Resultado de la pregunta */}
      {answer && (
        <div
          className={`mt-4 rounded-2xl p-4 ${
            answer.correct
              ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'
              : 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200'
          }`}
        >
          <p className="font-bold">{answer.correct ? '¡Correcto!' : 'Incorrecto'}</p>
          {!answer.correct && (
            <p className="mt-1 text-sm">
              Respuesta correcta:{' '}
              <strong>
                {correct
                  .map((k) => `${displayLetter(item.optionOrder.indexOf(k))}. ${question.options.find((o) => o.key === k)?.text}`)
                  .join(' · ')}
              </strong>
            </p>
          )}
          {question.suggested.length > 0 &&
            question.mostVoted.length > 0 &&
            question.suggested.join() !== question.mostVoted.join() && (
              <p className="mt-2 text-xs opacity-80">
                Ojo: la respuesta sugerida del PDF ({question.suggested.join(', ')}) no coincide con la más votada (
                {question.mostVoted.join(', ')}). Letras según el PDF.
              </p>
            )}
        </div>
      )}

      {answer && bank.settings.showExplanation && question.explanation && (
        <details className="card mt-3 p-4" open>
          <summary className="cursor-pointer text-sm font-semibold text-slate-700 dark:text-slate-300">
            Explicación (comentario de la comunidad)
          </summary>
          <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">{question.explanation}</p>
          <p className="mt-2 text-[11px] text-slate-400">Las letras del comentario se refieren al orden original del PDF.</p>
        </details>
      )}

      {/* Botonera fija inferior */}
      <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-slate-100/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex max-w-2xl gap-3 px-4 py-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <button className="btn-ghost" onClick={stopEarly}>
            Terminar
          </button>
          {answer ? (
            <button className="btn-primary flex-1" onClick={next} autoFocus>
              {index + 1 >= total ? 'Ver resultado' : 'Siguiente →'}
            </button>
          ) : needed > 1 ? (
            <button className="btn-primary flex-1" disabled={selected.length !== needed} onClick={() => submit(selected)}>
              Comprobar ({selected.length}/{needed})
            </button>
          ) : (
            <span className="flex flex-1 items-center justify-center text-sm text-slate-500">Toca una respuesta</span>
          )}
        </div>
      </div>
    </div>
  )
}

/** Une las líneas cortadas del PDF en párrafos legibles. */
function tidy(text: string): string {
  return text
    .split('\n')
    .reduce<string[]>((acc, line) => {
      const prev = acc[acc.length - 1]
      // Si la línea anterior no acaba en puntuación, es la misma frase partida
      if (prev !== undefined && !/[.?!:)]$/.test(prev) && !/^(HOTSPOT|-)$/.test(prev)) acc[acc.length - 1] = `${prev} ${line}`
      else acc.push(line)
      return acc
    }, [])
    .join('\n')
}
