import { useRef, useState } from 'react'
import { Header, ProgressBar } from '../components/ui'
import { href, navigate } from '../router'
import { parseQuestions, type ParseResult } from '../lib/parser'
import { DEFAULT_SETTINGS, parseBankFile, saveBank } from '../lib/storage'
import { uid } from '../lib/quiz'
import type { Bank } from '../lib/types'

type State =
  | { step: 'pick' }
  | { step: 'reading'; page: number; total: number }
  | { step: 'review'; result: ParseResult; fileName: string }
  | { step: 'error'; message: string }

function defaultName(fileName: string): string {
  return fileName
    .replace(/\.(pdf|json)$/i, '')
    .replace(/\(\d+\)$/, '')
    .replace(/[_]+/g, ' ')
    .replace(/,?\s*Page\s*\d+.*$/i, '')
    .replace(/\s*(?:Exam\s+)+(?:Actual\s+)?Q&As.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export default function ImportView() {
  const [state, setState] = useState<State>({ step: 'pick' })
  const [name, setName] = useState('')
  const [showSkipped, setShowSkipped] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  async function onFile(file: File) {
    setName(defaultName(file.name))
    try {
      if (/\.json$/i.test(file.name)) {
        const imported = parseBankFile(await file.text())
        setName(imported.name)
        setState({ step: 'review', result: { questions: imported.questions, skipped: imported.skipped ?? [] }, fileName: imported.fileName })
        return
      }
      setState({ step: 'reading', page: 0, total: 0 })
      const { readPdfText } = await import('../lib/pdf') // PDF.js solo se carga al importar
      const text = await readPdfText(file, (page, total) => setState({ step: 'reading', page, total }))
      const result = parseQuestions(text)
      if (result.questions.length === 0) {
        setState({
          step: 'error',
          message:
            'No se ha encontrado ninguna pregunta en este PDF. Comprueba que tenga texto seleccionable (no imágenes escaneadas) y un formato del tipo "Question #: 1 … A. … B. … Suggested Answer: B".',
        })
        return
      }
      setState({ step: 'review', result, fileName: file.name })
    } catch (e) {
      console.error(e)
      setState({ step: 'error', message: `No se ha podido leer el archivo: ${(e as Error).message}` })
    }
  }

  async function save() {
    if (state.step !== 'review') return
    const bank: Bank = {
      id: uid(),
      name: name.trim() || defaultName(state.fileName) || 'Banco de preguntas',
      fileName: state.fileName,
      createdAt: Date.now(),
      questions: state.result.questions,
      skipped: state.result.skipped,
      settings: { ...DEFAULT_SETTINGS },
      stats: {},
    }
    await saveBank(bank)
    navigate({ name: 'bank', id: bank.id }, true)
  }

  return (
    <>
      <Header title="Añadir preguntas" back={href({ name: 'home' })} />

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf,.json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />

      {(state.step === 'pick' || state.step === 'error') && (
        <>
          {state.step === 'error' && (
            <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
              {state.message}
            </div>
          )}
          <button
            onClick={() => inputRef.current?.click()}
            className="card flex w-full flex-col items-center gap-2 border-2 border-dashed p-10 text-center transition hover:border-indigo-400"
          >
            <span className="text-5xl">📄</span>
            <span className="font-semibold">Seleccionar PDF</span>
            <span className="text-sm text-slate-500">
              También puedes importar un banco exportado (.json) desde otro dispositivo
            </span>
          </button>
        </>
      )}

      {state.step === 'reading' && (
        <div className="card p-6">
          <p className="mb-3 font-medium">Leyendo el PDF…</p>
          <ProgressBar value={state.total ? (state.page / state.total) * 100 : 0} />
          <p className="mt-2 text-sm text-slate-500 tabular-nums">
            {state.total ? `Página ${state.page} de ${state.total}` : 'Abriendo archivo…'}
          </p>
        </div>
      )}

      {state.step === 'review' && (
        <div className="space-y-4">
          <div className="card p-5">
            <p className="text-3xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
              {state.result.questions.length}
            </p>
            <p className="text-slate-600 dark:text-slate-400">preguntas importadas</p>
            <ul className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-400">
              <li>· {state.result.questions.filter((q) => q.multi).length} de respuesta múltiple</li>
              <li>· {state.result.questions.filter((q) => q.explanation).length} con explicación de la comunidad</li>
              {state.result.skipped.length > 0 && (
                <li>
                  · {state.result.skipped.length} omitidas{' '}
                  <button className="font-medium text-indigo-600 underline dark:text-indigo-400" onClick={() => setShowSkipped((v) => !v)}>
                    {showSkipped ? 'ocultar' : 'ver por qué'}
                  </button>
                </li>
              )}
            </ul>
            {showSkipped && (
              <ul className="mt-3 max-h-72 space-y-2 overflow-auto rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                {state.result.skipped.map((s, i) => (
                  <li key={i}>
                    <span className="font-semibold">#{s.number}</span> — {s.reason}
                    <div className="truncate text-slate-500">{s.preview.replace(/\s+/g, ' ')}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card p-5">
            <label className="label" htmlFor="name">
              Nombre del banco
            </label>
            <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div className="flex gap-3">
            <button className="btn-secondary flex-1" onClick={() => setState({ step: 'pick' })}>
              Elegir otro
            </button>
            <button className="btn-primary flex-1" onClick={save}>
              Guardar
            </button>
          </div>
        </div>
      )}
    </>
  )
}
