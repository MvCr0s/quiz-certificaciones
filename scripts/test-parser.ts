// Uso: npx tsx scripts/test-parser.ts <texto.txt> [ids de pregunta a mostrar…]   (id = "12" o "2-12" para tema 2)
import { readFile } from 'node:fs/promises'
import { parseQuestions } from '../src/lib/parser.ts'

const [, , input, ...show] = process.argv
const text = await readFile(input, 'utf8')
const t0 = Date.now()
const { questions, skipped } = parseQuestions(text)
console.log(`Tiempo de análisis: ${Date.now() - t0} ms`)

console.log(`Preguntas válidas: ${questions.length}`)
console.log(`Omitidas: ${skipped.length}`)
for (const s of skipped) console.log(`  #${s.number}: ${s.reason} — ${s.preview.replace(/\s+/g, ' ').slice(0, 90)}`)

const multi = questions.filter((q) => q.multi).length
const withExpl = questions.filter((q) => q.explanation).length
const disagree = questions.filter(
  (q) => q.mostVoted.length && q.suggested.length && q.mostVoted.join('') !== q.suggested.join(''),
)
const optCounts: Record<number, number> = {}
for (const q of questions) optCounts[q.options.length] = (optCounts[q.options.length] ?? 0) + 1
console.log(`Múltiples: ${multi} | Con explicación: ${withExpl} | Nº opciones: ${JSON.stringify(optCounts)}`)
console.log(`Sugerida ≠ más votada: ${disagree.length}`)

// Huecos de numeración por tema
const byTopic = new Map<number, Set<number>>()
for (const q of questions) {
  const t = q.topic ?? 1
  if (!byTopic.has(t)) byTopic.set(t, new Set())
  byTopic.get(t)!.add(q.number)
}
for (const s of skipped) byTopic.get(1)?.add(s.number) // los omitidos no guardan tema: aproximación
for (const [t, nums] of byTopic) {
  const max = Math.max(...nums)
  const missing: number[] = []
  for (let n = 1; n <= max; n++) if (!nums.has(n)) missing.push(n)
  console.log(`Tema ${t}: ${nums.size} preguntas (1–${max}), huecos: ${missing.slice(0, 20).join(', ') || 'ninguno'}`)
}

// Restos de caracteres rotos
const broken = questions.filter((q) =>
  /[\u0000�-]/.test(q.text + q.options.map((o) => o.text).join('')),
)
console.log(`Preguntas con caracteres rotos: ${broken.length}`)
const longOpts = questions.flatMap((q) => q.options.filter((o) => o.text.length > 400).map((o) => `${q.id}${o.key}`))
console.log(`Opciones sospechosamente largas (>400): ${longOpts.length} ${longOpts.slice(0, 10).join(' ')}`)

for (const id of show) {
  const q = questions.find((x) => x.id === id)
  console.log('\n' + JSON.stringify(q, null, 2))
}
