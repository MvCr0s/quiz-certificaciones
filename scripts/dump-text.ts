// Uso: npx tsx scripts/dump-text.ts <ruta.pdf> <salida.txt>
import { readFile, writeFile } from 'node:fs/promises'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { extractPdfText } from '../src/lib/pdfText.ts'

const [, , input, output] = process.argv
const data = new Uint8Array(await readFile(input))
const doc = await getDocument({ data }).promise
const text = await extractPdfText(doc)
await writeFile(output, text, 'utf8')
console.log(`${doc.numPages} páginas, ${text.length} caracteres`)
