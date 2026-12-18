/** Splits a contract into clauses. Works on plain text with one paragraph per line. */

export interface Clause {
  index: number
  /** "Điều 5", "Article 5", "5" or "" for text before the first heading. */
  label: string
  number: string
  title: string
  paragraphs: string[]
}

const NAMED = /^\s*((?:Điều|Article|Clause|Section)\s+(\d+[A-Za-z]?))\s*(?:[.:)\-–]\s*|\s+|$)(.*)$/iu
const PLAIN = /^\s*(\d{1,2})\s*[.)]\s+(\p{Lu}.*)$/u

/** One way of writing every accented letter, plain spaces, plain quotes. */
export function tidy(text: string): string {
  return text.normalize('NFC').replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/[\u200b\ufeff]/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[ \t]+/g, ' ').trim()
}

/** A sentence such as "Điều 5 của Hợp đồng này quy định..." refers to a clause and does not start one. */
function isHeading(rest: string): boolean {
  return !/^(của|và|hoặc|hay|thì|này|nêu|quy định|of|and|or|shall|above|below)(?=[\s,.]|$)/iu.test(rest)
}

export function parse(text: string): Clause[] {
  const lines = text.split(/\r?\n/).map(tidy).filter(Boolean)
  const named = lines.some((line) => { const m = NAMED.exec(line); return m && isHeading(m[3]!) })
  const clauses: Clause[] = []
  let current: Clause = { index: 0, label: '', number: '', title: '', paragraphs: [] }
  for (const line of lines) {
    const match = named ? NAMED.exec(line) : PLAIN.exec(line)
    const rest = match ? match[named ? 3 : 2]! : ''
    // Without named headings, "1. Short title" starts a clause, and a long numbered sentence is a paragraph.
    if (match && (named ? isHeading(rest) : rest.length <= 90)) {
      if (current.label || current.paragraphs.length) clauses.push(current)
      const number = match[named ? 2 : 1]!
      // "Điều 5. Bên A phải trả..." has its whole text on the heading line.
      const long = rest.length > 120
      current = { index: clauses.length, label: named ? match[1]! : number, number, title: long ? '' : rest, paragraphs: long ? [rest] : [] }
    } else current.paragraphs.push(line)
  }
  if (current.label || current.paragraphs.length) clauses.push(current)
  return clauses
}

export function clauseText(clause: Clause): string {
  return [clause.title, ...clause.paragraphs].filter(Boolean).join('\n')
}
