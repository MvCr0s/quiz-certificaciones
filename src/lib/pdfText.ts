// Reconstruye líneas de texto a partir de un documento PDF.js.
// Se usa tanto en el navegador como en los scripts de prueba en Node.

interface TextItemLike {
  str: string
  transform: number[]
  width: number
  height: number
}

interface PageLike {
  getTextContent(): Promise<{ items: unknown[] }>
}

export interface PdfDocLike {
  numPages: number
  getPage(n: number): Promise<PageLike>
}

function isTextItem(it: unknown): it is TextItemLike {
  return typeof it === 'object' && it !== null && 'str' in it && 'transform' in it
}

/** Convierte una página en líneas ordenadas de arriba a abajo y de izquierda a derecha. */
async function pageToLines(page: PageLike): Promise<string[]> {
  const content = await page.getTextContent()
  const items = content.items.filter(isTextItem).filter((it) => it.str.length > 0)

  type Row = { y: number; parts: { x: number; end: number; str: string }[] }
  const rows: Row[] = []
  for (const it of items) {
    const x = it.transform[4]
    const y = it.transform[5]
    const h = Math.abs(it.height || it.transform[3] || 10)
    const tol = Math.max(2, h * 0.4)
    let row = rows.find((r) => Math.abs(r.y - y) <= tol)
    if (!row) {
      row = { y, parts: [] }
      rows.push(row)
    }
    row.parts.push({ x, end: x + (it.width || 0), str: it.str })
  }

  rows.sort((a, b) => b.y - a.y) // en PDF la Y crece hacia arriba
  return rows.map((r) => {
    r.parts.sort((a, b) => a.x - b.x)
    let line = ''
    let lastEnd: number | null = null
    for (const p of r.parts) {
      if (lastEnd !== null && p.x - lastEnd > 1 && !line.endsWith(' ') && !p.str.startsWith(' ')) {
        line += ' '
      }
      line += p.str
      lastEnd = p.end
    }
    return line.replace(/\s+/g, ' ').trim()
  })
}

export async function extractPdfText(
  doc: PdfDocLike,
  onProgress?: (page: number, total: number) => void,
): Promise<string> {
  const out: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    out.push(...(await pageToLines(page)))
    onProgress?.(i, doc.numPages)
  }
  return out.join('\n')
}
