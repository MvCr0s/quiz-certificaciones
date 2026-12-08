import type { Question, SkippedQuestion } from './types'

// ---------------------------------------------------------------------------
// Expresiones del formato. Son flexibles para admitir variantes
// (ExamTopics "Question #: 12", "QUESTION 12", "NEW QUESTION 12", "Correct Answer: B"…)
// ---------------------------------------------------------------------------
const QUESTION_HEADER = /^(?:NEW\s+)?QUESTION\s*(?:#|NO\.?)?\s*:?\s*(\d+)\b\s*(.*)$/i
const TOPIC_LINE = /^Topic\s*#?\s*:?\s*\d+\s*$/i
const OPTION_LINE = /^(?:[•●▪■◦○�*-]\s*)?([A-H])[.)]\s+(.*)$/
const ANSWER_LINE = /^(?:Suggested|Correct)?\s*Answers?\s*:\s*([A-H](?:\s*[,&]\s*[A-H]|[A-H])*)?[^A-Za-z]*$/
const HIDE_ANSWER = /^(?:Hide|Show|Reveal)\s+(?:Solution|Answer)\s*$/i
const MOST_VOTED = /\s*Most Voted\s*$/i
const UPVOTED = /^upvoted\s+\d+\s+times?\s*$/i
const UPVOTED_N = /^upvoted\s+(\d+)\s+times?/i
const COMMENT_DATE = /\b(?:\d+\s+(?:year|month|week|day|hour|minute|second)s?,?\s*)+ago\s*$/i
const SELECTED_ANSWER = /^Selected Answer:\s*([A-H]+)?\b.*$/i
const VOTE_DIST_TITLE = /^Community vote distribution\s*$/i
const VOTE_DIST = /^(?:[A-H]+\s*\(\d+%\)\s*)+$/
const CHOOSE_N = /\((?:choose|select)\s+(two|three|four|2|3|4)\.?\)/i
const IMAGE_QUESTION = /^(?:HOTSPOT|DRAG\s*DROP|DRAG-DROP)\b/i

// Spam habitual en los comentarios (webs de "dumps", autopromoción…)
const SPAM = /(https?:\/\/|www\.|\.com\b|\.net\b|\.io\b|pro version|p2pcerts|examtopicspro|dumps?\b|whatsapp|telegram|discount|contact me)/i

// Enlaces a documentación oficial: no cuentan como spam
const OFFICIAL_DOCS = /\S*(?:aws\.amazon\.com|docs\.microsoft\.com|learn\.microsoft\.com|cloud\.google\.com)\S*/gi
const WORDS: Record<string, number> = { two: 2, three: 3, four: 4 }
const CYRILLIC: Record<string, string> = { А: 'A', В: 'B', С: 'C', Е: 'E' }

export interface ParseResult {
  questions: Question[]
  skipped: SkippedQuestion[]
}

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
    .filter((c) => c.text.length >= 60 && !SPAM.test(c.text.replace(OFFICIAL_DOCS, '')))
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

function parseBlock(number: number, headerRest: string, lines: string[]): Question | SkippedQuestion {
  const stem: string[] = []
  if (headerRest.trim()) stem.push(headerRest.trim())

  const options: { key: string; text: string; mostVoted: boolean }[] = []
  let suggested: string[] = []
  let i = 0

  // 1) Enunciado y opciones hasta "Hide Answer" / "Suggested Answer"
  for (; i < lines.length; i++) {
    const line = lines[i]
    if (TOPIC_LINE.test(line)) continue
    if (HIDE_ANSWER.test(line)) break
    const ans = ANSWER_LINE.exec(line)
    if (ans) break
    const opt = OPTION_LINE.exec(line)
    const expected = String.fromCharCode(65 + options.length)
    if (opt && opt[1] === expected) {
      options.push({ key: opt[1], text: opt[2], mostVoted: false })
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
      reason: isImage ? 'Pregunta de imagen (HOTSPOT / arrastrar)' : 'No se encontraron opciones de respuesta',
      preview: text.slice(0, 160),
    }
  }
  const keys = options.map((o) => o.key)
  let mostVoted = options.filter((o) => o.mostVoted).map((o) => o.key)
  if (!mostVoted.length) {
    // Respaldo: "Community vote distribution" → "B (80%) A (20%)"
    const dist = rest.find((l) => VOTE_DIST.test(l))
    const top = dist ? /^([A-H]+)\s*\(/.exec(dist)?.[1] : undefined
    if (top && lettersOf(top).every((l) => keys.includes(l))) mostVoted = lettersOf(top)
  }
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
    id: String(number),
    number,
    text,
    options: options.map(({ key, text }) => ({ key, text })),
    suggested,
    mostVoted,
    multi,
    explanation: pickExplanation(parseComments(rest), correctForExplanation),
  }
}

/** Convierte el texto completo del PDF en preguntas. */
export function parseQuestions(fullText: string): ParseResult {
  const lines = fullText
    .split(/\r?\n/)
    .map((l) => l.replace(/ /g, ' ').replace(/\s+/g, ' ').trim())
    // Letras cirílicas con aspecto latino (А В С Е) que a veces aparecen en las respuestas
    .map((l) => (/answers?\s*:/i.test(l) ? l.replace(/[АВСЕ]/g, (c) => CYRILLIC[c]) : l))
    .filter(Boolean)

  const blocks: { number: number; rest: string; lines: string[] }[] = []
  for (const line of lines) {
    const h = QUESTION_HEADER.exec(line)
    if (h) {
      blocks.push({ number: Number(h[1]), rest: h[2] ?? '', lines: [] })
    } else if (blocks.length) {
      blocks[blocks.length - 1].lines.push(line)
    }
  }

  const questions: Question[] = []
  const skipped: SkippedQuestion[] = []
  const seen = new Set<string>()
  for (const b of blocks) {
    const r = parseBlock(b.number, b.rest, b.lines)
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
