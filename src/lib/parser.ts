import type { Question, SkippedQuestion } from './types'

// ---------------------------------------------------------------------------
// Expresiones del formato. Son flexibles para admitir variantes
// (ExamTopics "Question #: 12", "QUESTION 12", "NEW QUESTION 12", "Correct Answer: B"…)
// ---------------------------------------------------------------------------
// Cabecera: "Question #: 12", "Question #12 Topic 2", "NEW QUESTION 12", "QUESTION 12", "QUESTION NO: 12".
// Es estricta (línea completa) para no confundirla con comentarios que empiezan por "question 5 is…".
const QUESTION_HEADER =
  /^(?:Question\s*#\s*:?\s*(\d+)|NEW QUESTION\s*:?\s*(\d+)|QUESTION\s+(?:NO\.?\s*:?\s*)?(\d+))\s*(?:[-–]?\s*Topic\s*#?\s*:?\s*(\d+))?\s*$/
const TOPIC_LINE = /^Topic\s*#?\s*:?\s*(\d+)\s*$/i
const OPTION_LINE = /^(?:[•●▪■◦○�*-]\s*)?([A-H])[.)]\s+(.*)$/
// "Suggested Answer: B", "Correct Answer: D E", "Answer: A, C"
const ANSWER_LINE = /^(?:Suggested|Correct)?\s*Answers?\s*:\s*([A-H](?:\s*[,&]?\s*[A-H])*)?[^A-Za-z]*$/
const EMPTY_OPTION = /^(?:[•●▪■◦○�*-]\s*)?[A-H][.)]\s*$/
const HIDE_ANSWER = /^(?:Hide|Show|Reveal)\s+(?:Solution|Answer)\s*$/i
const MOST_VOTED = /\s*Most Voted\s*$/i
const UPVOTED = /^upvoted\s+\d+\s+times?\s*$/i
const UPVOTED_N = /^upvoted\s+(\d+)\s+times?/i
const COMMENT_DATE = /\b(?:\d+\s+(?:year|month|week|day|hour|minute|second)s?,?\s*)+ago\s*$/i
const SELECTED_ANSWER = /^Selected Answer:\s*([A-H]+)?\b.*$/i
const VOTE_DIST_TITLE = /^Community vote distribution\s*$/i
// "B (67%) A (33%)", "A (87%) 9%", "DE (63%) AD (18%) Other"
const VOTE_DIST = /^[A-H]+\s*\(\d+%\)(?:\s*(?:[A-H]+\s*\(\d+%\)|\d+%|Other))*\s*$/
const CHOOSE_N = /\((?:choose|select)\s+(two|three|four|2|3|4)\.?\)/i
const IMAGE_QUESTION = /^(?:HOTSPOT|DRAG\s*DROP|DRAG-DROP)\b/i

// Spam habitual en los comentarios (webs de "dumps", autopromoción…)
const SPAM =
  /(https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|io|ly|org|co|xyz|info|me|site|online|in|us|pro)\b|pro version|p2pcerts|examtopicspro|dumps?\b|whatsapp|telegram|discount|contact me|still valid|passed (?:the|my) exam)/i
const URL = /\S+\.\S+\/\S*/g

// Enlaces a documentación oficial: no cuentan como spam
const OFFICIAL_DOCS = /\S*(?:aws\.amazon\.com|docs\.microsoft\.com|learn\.microsoft\.com|cloud\.google\.com)\S*/gi
const WORDS: Record<string, number> = { two: 2, three: 3, four: 4 }
const CYRILLIC: Record<string, string> = { А: 'A', В: 'B', С: 'C', Е: 'E' }

export interface ParseResult {
  questions: Question[]
  skipped: SkippedQuestion[]
}

const nextLetter = (l: string) => String.fromCharCode(l.charCodeAt(0) + 1)

function lettersOf(raw: string | undefined): string[] {
  if (!raw) return []
  return Array.from(new Set(raw.toUpperCase().replace(/[^A-H]/g, '').split(''))).sort()
}

interface Comment {
  text: string
  votes: number
  selected: string[]
}

/** Divide la zona de comentarios en comentarios individuales. */
function parseComments(lines: string[]): Comment[] {
  const comments: Comment[] = []
  let buf: string[] = []
  for (const line of lines) {
    if (UPVOTED.test(line)) {
      const votes = Number(UPVOTED_N.exec(line)?.[1] ?? 0)
      comments.push(buildComment(buf, votes))
      buf = []
    } else {
      buf.push(line)
    }
  }
  if (buf.length) comments.push(buildComment(buf, 0))
  return comments.filter((c) => c.text.length > 0)
}

function buildComment(raw: string[], votes: number): Comment {
  const lines = raw.filter(
    (l) => !ANSWER_LINE.test(l) && !HIDE_ANSWER.test(l) && !VOTE_DIST_TITLE.test(l) && !VOTE_DIST.test(l),
  )
  // Cabecera: usuario + (Highly Voted / Most Recent) + fecha "... ago"
  const dateIdx = lines.findIndex((l) => COMMENT_DATE.test(l))
  let body = dateIdx >= 0 && dateIdx <= 2 ? lines.slice(dateIdx + 1) : lines
  let selected: string[] = []
  body = body.filter((l) => {
    const m = SELECTED_ANSWER.exec(l)
    if (m) {
      selected = lettersOf(m[1])
      return false
    }
    return true
  })
  return { text: body.join(' ').replace(/\s+/g, ' ').trim(), votes, selected }
}

/** Elige el comentario más útil como explicación. */
function pickExplanation(comments: Comment[], correct: string[]): string | undefined {
  const key = correct.join('')
  const candidates = comments
    .filter((c) => {
      const withoutDocs = c.text.replace(OFFICIAL_DOCS, '')
      // Debe tener texto real (no solo un enlace) y no ser publicidad
      return withoutDocs.replace(URL, '').trim().length >= 60 && !SPAM.test(withoutDocs)
    })
    .map((c) => {
      const agrees = c.selected.length ? c.selected.join('') === key : c.text.toUpperCase().startsWith(key)
      const disagrees = c.selected.length > 0 && c.selected.join('') !== key
      // Puntuación: votos + bonus si coincide con la respuesta + bonus por longitud razonable
      const score = c.votes * 3 + (agrees ? 10 : 0) - (disagrees ? 100 : 0) + Math.min(c.text.length, 600) / 100
      return { c, score }
    })
    .filter((x) => x.score > -50)
    .sort((a, b) => b.score - a.score)
  const best = candidates[0]?.c.text
  if (!best) return undefined
  return best.length > 1200 ? best.slice(0, 1200).trimEnd() + '…' : best
}

function parseBlock(number: number, headerTopic: number | undefined, lines: string[]): Question | SkippedQuestion {
  const stem: string[] = []
  let topic = headerTopic

  const options: { key: string; text: string; mostVoted: boolean }[] = []
  let suggested: string[] = []
  let imageOptions = false
  let i = 0

  // 1) Enunciado y opciones hasta "Hide Answer" / "Suggested Answer"
  for (; i < lines.length; i++) {
    const line = lines[i]
    const t = TOPIC_LINE.exec(line)
    if (t && !options.length) {
      topic ??= Number(t[1])
      continue
    }
    if (HIDE_ANSWER.test(line)) break
    const ans = ANSWER_LINE.exec(line)
    if (ans) break
    const opt = OPTION_LINE.exec(line)
    const prev = options[options.length - 1]?.key
    const expected = prev ? nextLetter(prev) : 'A'
    if (opt && opt[1] === expected) {
      options.push({ key: opt[1], text: opt[2], mostVoted: false })
    } else if (opt && prev && opt[1] === prev && /^[A-Z]/.test(opt[2])) {
      // Errata del PDF: letra repetida ("A, B, B, D") → se le asigna la que toca
      options.push({ key: expected, text: opt[2], mostVoted: false })
    } else if (opt && opt[1] === nextLetter(expected) && /^[A-Z]/.test(opt[2])) {
      // Errata del PDF: falta una opción ("B, C, D" sin A) → se conserva la letra original
      options.push({ key: opt[1], text: opt[2], mostVoted: false })
    } else if (EMPTY_OPTION.test(line)) {
      imageOptions = true
    } else if (options.length) {
      options[options.length - 1].text += ' ' + line
    } else {
      stem.push(line)
    }
  }

  // 2) Respuesta sugerida (puede estar antes o después de los comentarios)
  const rest = lines.slice(i)
  for (let j = 0; j < rest.length; j++) {
    const m = ANSWER_LINE.exec(rest[j])
    if (m) {
      suggested = lettersOf(m[1])
      // A veces la letra va en la línea siguiente
      if (!suggested.length && rest[j + 1] && /^[A-H]{1,5}$/.test(rest[j + 1].trim())) {
        suggested = lettersOf(rest[j + 1])
      }
      if (suggested.length) break
    }
  }

  for (const o of options) {
    if (MOST_VOTED.test(o.text)) {
      o.mostVoted = true
      o.text = o.text.replace(MOST_VOTED, '')
    }
    o.text = o.text.replace(/\s+/g, ' ').trim()
  }

  const text = stem.join('\n').trim()
  const isImage = stem.some((l) => IMAGE_QUESTION.test(l))
  if (options.length < 2) {
    return {
      number,
      reason: isImage
        ? 'Pregunta de imagen (HOTSPOT / arrastrar)'
        : imageOptions
          ? 'Las opciones son imágenes'
          : 'No se encontraron opciones de respuesta',
      preview: text.slice(0, 160),
    }
  }
  const keys = options.map((o) => o.key)
  // Más votada: se usa la distribución de votos ("B (67%) A (33%)") porque es el dato real;
  // la marca "Most Voted" de las opciones a veces está mal colocada en el PDF y solo sirve de respaldo.
  let mostVoted: string[] = []
  const dist = rest.find((l) => VOTE_DIST.test(l))
  const top = dist ? /^([A-H]+)\s*\(/.exec(dist)?.[1] : undefined
  if (top && lettersOf(top).every((l) => keys.includes(l))) mostVoted = lettersOf(top)
  if (!mostVoted.length) mostVoted = options.filter((o) => o.mostVoted).map((o) => o.key)
  if (!suggested.length && !mostVoted.length) {
    return { number, reason: 'No se encontró la respuesta correcta', preview: text.slice(0, 160) }
  }
  if (suggested.some((l) => !keys.includes(l))) {
    if (!mostVoted.length) {
      return { number, reason: `La respuesta (${suggested.join('')}) no coincide con las opciones`, preview: text.slice(0, 160) }
    }
    suggested = []
  }

  const correctForExplanation = mostVoted.length ? mostVoted : suggested
  const choose = CHOOSE_N.exec(text)
  const chooseN = choose ? (WORDS[choose[1].toLowerCase()] ?? Number(choose[1])) : 0
  const multi = chooseN > 1 || suggested.length > 1 || mostVoted.length > 1

  return {
    // Algunos PDF reinician la numeración en cada tema: el id incluye el tema si no es el 1
    id: topic && topic > 1 ? `${topic}-${number}` : String(number),
    number,
    ...(topic && topic > 1 ? { topic } : {}),
    text,
    options: options.map(({ key, text }) => ({ key, text })),
    suggested,
    mostVoted,
    multi,
    explanation: pickExplanation(parseComments(rest), correctForExplanation),
  }
}

// ---------------------------------------------------------------------------
// Ligaduras perdidas: algunas fuentes convierten "fi", "ff", "fl", "ffi", "ffl" en un carácter
// nulo ("Con\0gure", "tra\0c"). Se reconstruye cada palabra probando las variantes y eligiendo
// la que aparece escrita entera en el propio documento (con un diccionario mínimo de respaldo).
// ---------------------------------------------------------------------------
const LIGATURES = ['fi', 'ff', 'fl', 'ffi', 'ffl']
// eslint-disable-next-line no-control-regex -- el carácter nulo es justo lo que se busca
const BROKEN_LIGATURE = /[\u0000�]/
const KNOWN_STEMS =
  'file filter first fix final find field fleet flow flex traffic efficien effect offer office differ specific specif certific configur notific profil prefix suffix defin identif classific modif sufficien benefit buffer flag flash float floor fluctua offline overflow staff stuff affect effort shift'.split(
    ' ',
  )

function fixLigatures(text: string): string {
  if (!BROKEN_LIGATURE.test(text)) return text
  const freq = new Map<string, number>()
  for (const w of text.toLowerCase().match(/[a-z]{4,}/g) ?? []) freq.set(w, (freq.get(w) ?? 0) + 1)
  const cache = new Map<string, string>()
  // eslint-disable-next-line no-control-regex
  return text.replace(/([A-Za-z]*)[\u0000�]([A-Za-z]*)/g, (_whole, pre: string, post: string) => {
    const key = `${pre}|${post}`
    const hit = cache.get(key)
    if (hit !== undefined) return hit
    let best = 'fi' // la más frecuente en inglés
    let bestScore = 0
    for (const lig of LIGATURES) {
      const word = (pre + lig + post).toLowerCase()
      const score = (freq.get(word) ?? 0) * 10 + (KNOWN_STEMS.some((s) => word.includes(s)) ? 1 : 0)
      if (score > bestScore) {
        best = lig
        bestScore = score
      }
    }
    const fixed = pre + best + post
    cache.set(key, fixed)
    return fixed
  })
}

/** Convierte el texto completo del PDF en preguntas. */
export function parseQuestions(fullText: string): ParseResult {
  const lines = fixLigatures(fullText)
    // Iconos de fuentes privadas (Font Awesome, etc.) que aparecen en los comentarios
    .replace(/[-]/g, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/ /g, ' ').replace(/\s+/g, ' ').trim())
    // Letras cirílicas con aspecto latino (А В С Е) que a veces aparecen en las respuestas
    .map((l) => (/answers?\s*:/i.test(l) ? l.replace(/[АВСЕ]/g, (c) => CYRILLIC[c]) : l))
    .filter(Boolean)

  const blocks: { number: number; topic?: number; lines: string[] }[] = []
  for (const line of lines) {
    const h = QUESTION_HEADER.exec(line)
    if (h) {
      blocks.push({ number: Number(h[1] ?? h[2] ?? h[3]), topic: h[4] ? Number(h[4]) : undefined, lines: [] })
    } else if (blocks.length) {
      blocks[blocks.length - 1].lines.push(line)
    }
  }

  // Un "Question #222" escrito dentro de un comentario crea un bloque falso: si no tiene opciones,
  // ni respuesta, ni es de imagen, se devuelve al bloque anterior.
  const merged: typeof blocks = []
  for (const b of blocks) {
    const isReal = b.lines.some(
      (l) => OPTION_LINE.test(l) || EMPTY_OPTION.test(l) || ANSWER_LINE.test(l) || IMAGE_QUESTION.test(l),
    )
    if (!isReal && merged.length) merged[merged.length - 1].lines.push(...b.lines)
    else merged.push(b)
  }

  const questions: Question[] = []
  const skipped: SkippedQuestion[] = []
  const seen = new Set<string>()
  for (const b of merged) {
    const r = parseBlock(b.number, b.topic, b.lines)
    if ('reason' in r) {
      skipped.push(r)
      continue
    }
    // Evita duplicados (mismo número repetido) dándoles un id único
    let id = r.id
    let n = 2
    while (seen.has(id)) id = `${r.id}-${n++}`
    seen.add(id)
    questions.push({ ...r, id })
  }
  return { questions, skipped }
}

/** Respuesta correcta según la fuente elegida, con respaldo a la otra. */
export function correctAnswer(q: Question, source: 'suggested' | 'voted'): string[] {
  // Si la comunidad marcó menos opciones de las pedidas ("Choose two"), se usa la sugerida
  const votedOk = q.mostVoted.length > 0 && (!q.multi || q.mostVoted.length >= q.suggested.length)
  if (source === 'voted') return votedOk ? q.mostVoted : q.suggested
  return q.suggested.length ? q.suggested : q.mostVoted
}
