// Uso: npx tsx scripts/test-parser.ts <texto.txt> [números de pregunta a mostrar…]
import { readFile } from 'node:fs/promises'
import { parseQuestions } from '../src/lib/parser.ts'

const [, , input, ...show] = process.argv
const text = await readFile(input, 'utf8')
const { questions, skipped } = parseQuestions(text)

console.log(`Preguntas válidas: ${questions.length}`)
console.log(`Omitidas: ${skipped.length}`)
for (const s of skipped) console.log(`  #${s.number}: ${s.reason} — ${s.preview.slice(0, 70)}`)

const multi = questions.filter((q) => q.multi).length
const withExpl = questions.filter((q) => q.explanation).length
const disagree = questions.filter(
  (q) => q.mostVoted.length && q.suggested.length && q.mostVoted.join('') !== q.suggested.join(''),
)
const optCounts: Record<number, number> = {}
for (const q of questions) optCounts[q.options.length] = (optCounts[q.options.length] ?? 0) + 1
console.log(`Múltiples: ${multi} | Con explicación: ${withExpl} | Nº opciones: ${JSON.stringify(optCounts)}`)
console.log(`Suggested ≠ Most Voted: ${disagree.length} → ${disagree.map((q) => `#${q.number}(${q.suggested.join('')}/${q.mostVoted.join('')})`).join(' ')}`)
const numbers = questions.map((q) => q.number)
const missing: number[] = []
for (let n = 1; n <= Math.max(...numbers); n++) if (!numbers.includes(n) && !skipped.some((s) => s.number === n)) missing.push(n)
console.log(`Números sin bloque: ${missing.join(', ') || 'ninguno'}`)

for (const n of show) {
  const q = questions.find((x) => x.number === Number(n))
  console.log('\n' + JSON.stringify(q, null, 2))
}
