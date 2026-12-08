// Carga del PDF en el navegador con PDF.js (build "legacy" para máxima compatibilidad móvil).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { extractPdfText } from './pdfText'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export async function readPdfText(
  file: File,
  onProgress?: (page: number, total: number) => void,
): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer())
  const task = pdfjs.getDocument({ data })
  try {
    return await extractPdfText(await task.promise, onProgress)
  } finally {
    await task.destroy()
  }
}
