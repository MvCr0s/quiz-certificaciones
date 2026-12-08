import { useEffect, useState } from 'react'
import { Header, Loading } from '../components/ui'
import { href } from '../router'
import { listBanks, type BankMeta } from '../lib/storage'

export default function Home() {
  const [banks, setBanks] = useState<BankMeta[] | null>(null)

  useEffect(() => {
    listBanks().then(setBanks)
  }, [])

  return (
    <>
      <Header title="Cuestionarios" />

      <a href={href({ name: 'import' })} className="btn-primary mb-6 w-full py-4 text-base">
        <span className="text-xl leading-none">+</span> Añadir PDF de preguntas
      </a>

      {banks === null ? (
        <Loading />
      ) : banks.length === 0 ? (
        <div className="card p-6 text-center text-slate-600 dark:text-slate-400">
          <p className="mb-2 text-4xl">📄</p>
          <p className="font-medium text-slate-800 dark:text-slate-200">Aún no tienes ningún banco de preguntas</p>
          <p className="mt-1 text-sm">
            Sube un PDF con preguntas tipo test (por ejemplo, de ExamTopics) y la app extraerá todas las preguntas y
            respuestas.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {banks.map((b) => (
            <li key={b.id}>
              <a href={href({ name: 'bank', id: b.id })} className="card block p-4 transition hover:border-indigo-400">
                <div className="font-semibold">{b.name}</div>
                <div className="mt-0.5 text-sm text-slate-500">
                  {b.questionCount} preguntas · {new Date(b.createdAt).toLocaleDateString()}
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-10 text-center text-xs text-slate-400">
        Todo se guarda en este dispositivo. Ningún PDF sale de tu navegador.
      </p>
    </>
  )
}
