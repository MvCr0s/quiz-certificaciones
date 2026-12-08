import { useEffect, useState } from 'react'
import { Header, Loading } from '../components/ui'
import { href, navigate } from '../router'
import { buildSession, failedQuestions, formatPercent } from '../lib/quiz'
import {
  clearSession,
  deleteBank,
  exportBank,
  getAttempts,
  getBank,
  getSession,
  saveBank,
  saveSession,
} from '../lib/storage'
import type { AttemptSummary, Bank, BankSettings, Session } from '../lib/types'

const COUNT_PRESETS = [10, 25, 50, 100]

export default function BankView({ id }: { id: string }) {
  const [bank, setBank] = useState<Bank | null | undefined>(undefined)
  const [session, setSession] = useState<Session | undefined>()
  const [attempts, setAttempts] = useState<AttemptSummary[]>([])

  useEffect(() => {
    getBank(id).then((b) => setBank(b ?? null))
    getSession(id).then(setSession)
    getAttempts(id).then(setAttempts)
  }, [id])

  if (bank === undefined) return <Loading />
  if (bank === null)
    return (
      <>
        <Header title="No encontrado" back={href({ name: 'home' })} />
        <p className="text-slate-500">Este banco ya no existe en este dispositivo.</p>
      </>
    )

  const total = bank.questions.length
  const failed = failedQuestions(bank).length
  const s = bank.settings
  const inProgress = session && !session.finishedAt ? session : undefined
  const poolSize = s.onlyFailed && failed > 0 ? failed : total
  const willAsk = s.count === 'all' ? poolSize : Math.min(s.count, poolSize)

  async function update(patch: Partial<BankSettings>) {
    const next = { ...bank!, settings: { ...bank!.settings, ...patch } }
    setBank(next)
    await saveBank(next)
  }

  async function start() {
    if (inProgress && !confirm('Tienes un cuestionario a medias. ¿Empezar uno nuevo y descartarlo?')) return
    const sess = buildSession(bank!)
    await saveSession(sess)
    navigate({ name: 'quiz', id: bank!.id })
  }

  async function rename() {
    const name = prompt('Nuevo nombre', bank!.name)?.trim()
    if (!name) return
    const next = { ...bank!, name }
    setBank(next)
    await saveBank(next)
  }

  async function resetStats() {
    if (!confirm('¿Borrar el historial de aciertos/fallos de este banco?')) return
    const next = { ...bank!, stats: {} }
    setBank(next)
    await saveBank(next)
  }

  async function remove() {
    if (!confirm(`¿Eliminar "${bank!.name}" y todo su historial? No se puede deshacer.`)) return
    await deleteBank(bank!.id)
    navigate({ name: 'home' }, true)
  }

  function download() {
    const url = URL.createObjectURL(exportBank(bank!))
    const a = document.createElement('a')
    a.href = url
    a.download = `${bank!.name.replace(/[^\w\- ]+/g, '').trim() || 'banco'}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <Header
        title={bank.name}
        back={href({ name: 'home' })}
        right={
          <button className="btn-ghost px-2 py-2 text-xs" onClick={rename}>
            Renombrar
          </button>
        }
      />

      {inProgress && (
        <div className="card mb-4 flex items-center gap-3 border-indigo-300 p-4 dark:border-indigo-800">
          <div className="flex-1">
            <div className="font-semibold">Cuestionario a medias</div>
            <div className="text-sm text-slate-500">
              Pregunta {Math.min(inProgress.current + 1, inProgress.items.length)} de {inProgress.items.length}
            </div>
          </div>
          <a className="btn-primary" href={href({ name: 'quiz', id: bank.id })}>
            Continuar
          </a>
        </div>
      )}

      <section className="card mb-4 space-y-6 p-5">
        <h2 className="text-lg font-semibold">Configurar examen</h2>

        {/* Porcentaje para aprobar */}
        <div>
          <div className="mb-1.5 flex items-baseline justify-between">
            <label className="label mb-0" htmlFor="pass">
              Aciertos necesarios para aprobar
            </label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={100}
                className="input w-20 py-1 text-right tabular-nums"
                value={s.passPercent}
                onChange={(e) => update({ passPercent: clamp(Number(e.target.value), 1, 100) })}
              />
              <span className="font-semibold">%</span>
            </div>
          </div>
          <input
            id="pass"
            type="range"
            min={1}
            max={100}
            value={s.passPercent}
            onChange={(e) => update({ passPercent: Number(e.target.value) })}
            className="w-full accent-indigo-600"
          />
          <p className="text-xs text-slate-500">
            Con {willAsk} preguntas necesitas {Math.ceil((willAsk * s.passPercent) / 100)} aciertos.
          </p>
        </div>

        {/* Número de preguntas */}
        <div>
          <span className="label">Número de preguntas</span>
          <div className="flex flex-wrap gap-2">
            {COUNT_PRESETS.filter((n) => n < poolSize).map((n) => (
              <Chip key={n} active={s.count === n} onClick={() => update({ count: n })}>
                {n}
              </Chip>
            ))}
            <Chip active={s.count === 'all'} onClick={() => update({ count: 'all' })}>
              Todas ({poolSize})
            </Chip>
            <input
              type="number"
              min={1}
              max={poolSize}
              placeholder="Otro"
              className="input w-24 py-1.5"
              value={s.count !== 'all' && !COUNT_PRESETS.includes(s.count) ? s.count : ''}
              onChange={(e) => {
                const n = Number(e.target.value)
                if (n > 0) update({ count: n >= poolSize ? 'all' : n })
              }}
            />
          </div>
        </div>

        {/* Fuente de la respuesta correcta */}
        <div>
          <span className="label">Respuesta que se considera correcta</span>
          <div className="grid grid-cols-2 gap-2">
            <Chip active={s.answerSource === 'voted'} onClick={() => update({ answerSource: 'voted' })}>
              Más votada
            </Chip>
            <Chip active={s.answerSource === 'suggested'} onClick={() => update({ answerSource: 'suggested' })}>
              Sugerida
            </Chip>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            "Más votada" usa la elección de la comunidad (suele ser más fiable); si no hay votos, usa la sugerida.
          </p>
        </div>

        <Toggle
          checked={s.onlyFailed}
          disabled={failed === 0}
          onChange={(v) => update({ onlyFailed: v })}
          label="Solo preguntas falladas"
          hint={failed === 0 ? 'Todavía no has fallado ninguna' : `${failed} preguntas falladas la última vez que salieron`}
        />
        <Toggle
          checked={s.showExplanation}
          onChange={(v) => update({ showExplanation: v })}
          label="Mostrar explicación tras responder"
          hint="Comentario más votado del PDF que justifica la respuesta"
        />
      </section>

      <button className="btn-primary mb-8 w-full py-4 text-base" onClick={start}>
        Empezar ({willAsk} preguntas)
      </button>

      {attempts.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-lg font-semibold">Historial</h2>
          <ul className="card divide-y divide-slate-200 dark:divide-slate-800">
            {attempts.slice(0, 20).map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                    a.passed
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                  }`}
                >
                  {a.passed ? 'APTO' : 'NO APTO'}
                </span>
                <span className="flex-1 text-slate-500">{new Date(a.date).toLocaleString()}</span>
                <span className="tabular-nums">
                  {a.correct}/{a.total}
                </span>
                <span className="w-14 text-right font-semibold tabular-nums">{formatPercent(Math.round(a.percent))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-wrap justify-center gap-2 text-sm">
        <button className="btn-ghost" onClick={download}>
          Exportar (.json)
        </button>
        <button className="btn-ghost" onClick={resetStats}>
          Reiniciar estadísticas
        </button>
        {inProgress && (
          <button
            className="btn-ghost"
            onClick={async () => {
              await clearSession(bank.id)
              setSession(undefined)
            }}
          >
            Descartar cuestionario a medias
          </button>
        )}
        <button className="btn-danger" onClick={remove}>
          Eliminar banco
        </button>
      </section>
    </>
  )
}

function clamp(n: number, min: number, max: number) {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : min
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
        active
          ? 'border-indigo-600 bg-indigo-600 text-white'
          : 'border-slate-300 bg-white hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-800'
      }`}
    >
      {children}
    </button>
  )
}

function Toggle(props: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className={`flex items-start gap-3 ${props.disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input
        type="checkbox"
        className="mt-1 h-5 w-5 accent-indigo-600"
        checked={props.checked && !props.disabled}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span>
        <span className="block font-medium">{props.label}</span>
        {props.hint && <span className="block text-xs text-slate-500">{props.hint}</span>}
      </span>
    </label>
  )
}
