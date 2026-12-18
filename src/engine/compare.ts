import { diffArrays } from 'diff'
import { alignClauses, alignParagraphs, words } from './align'
import { factChanges, type FactChange } from './facts'
import { clauseText, parse, type Clause } from './parse'

export interface Piece { text: string; type: 'same' | 'removed' | 'added' }
/** pieces leaves out the paragraph's own number ("4.1. "), which is kept apart so that renumbering does not look like a change. */
export interface ParagraphPair { before: string | null; after: string | null; beforeNumber: string; afterNumber: string; pieces: Piece[] }

/** check: terms changed. wording: only other words changed. format: only numbering, case or punctuation. */
export type Level = 'check' | 'wording' | 'format' | 'same'

export interface Change {
  id: string
  before: Clause | null
  after: Clause | null
  level: Level
  moved: boolean
  renumbered: boolean
  facts: FactChange[]
  /** References in the new version that still use an old clause number. */
  staleReferences: { text: string; meant: string }[]
  paragraphs: ParagraphPair[]
}

export interface Comparison { before: Clause[]; after: Clause[]; changes: Change[] }

const tokens = (text: string) => text.match(/\s+|[\p{L}\p{N}]+(?:[.,/]\d+)*|[^\s\p{L}\p{N}]/gu) ?? []
/** "4.1. Bên A..." without its own number. */
const unnumbered = (text: string) => text.replace(/^\s*(?:\d+(?:\.\d+)*|[a-zđ])[.)]\s+/iu, '')
/** Keeps only what carries meaning: letters and digits, without case. */
const bare = (text: string) => words(unnumbered(text)).join(' ')

export function wordDiff(before: string, after: string): Piece[] {
  const pieces: Piece[] = []
  for (const part of diffArrays(tokens(before), tokens(after))) {
    const type = part.added ? 'added' : part.removed ? 'removed' : 'same'
    pieces.push({ type, text: part.value.join('') })
  }
  // "ba [-mươi-] [+tháng+]" with single shared spaces between changes is hard to read. Join such islands.
  const out: Piece[] = []
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i]!
    if (piece.type === 'same' && /^\s+$/.test(piece.text) && i && i < pieces.length - 1) { out.push({ type: 'removed', text: piece.text }, { type: 'added', text: piece.text }) } else out.push(piece)
  }
  const merged: Piece[] = []
  let removed = '', added = ''
  const flush = () => { if (removed.trim()) merged.push({ type: 'removed', text: removed }); if (added.trim()) merged.push({ type: 'added', text: added }); else if (removed.trim() === '' && added) merged.push({ type: 'same', text: added }); removed = added = '' }
  for (const piece of out) {
    if (piece.type === 'removed') removed += piece.text
    else if (piece.type === 'added') added += piece.text
    else { flush(); merged.push(piece) }
  }
  flush()
  return merged
}

/** Matched clauses that left their relative order: everything outside the longest increasing run. */
function movedClauses(partner: number[]): Set<number> {
  const rows = partner.map((j, i) => [i, j] as const).filter(([, j]) => j >= 0)
  const length = rows.map(() => 1), previous = rows.map(() => -1)
  let end = -1
  rows.forEach(([, j], x) => {
    for (let y = 0; y < x; y++) if (rows[y]![1] < j && length[y]! + 1 > length[x]!) { length[x] = length[y]! + 1; previous[x] = y }
    if (end < 0 || length[x]! > length[end]!) end = x
  })
  const kept = new Set<number>()
  for (; end >= 0; end = previous[end]!) kept.add(rows[end]![0])
  return new Set(rows.map(([i]) => i).filter((i) => !kept.has(i)))
}

const CLAUSE_REFERENCE = /(?<![\p{L}\p{N}])(Điều|Article|Clause|Section)\s+(\d+[A-Za-z]?)(?![\p{L}\p{N}])(?!\s+(?:của\s+)?(?:Bộ luật|Luật|Nghị định|Thông tư|Hiến pháp))/giu

export function compare(beforeText: string, afterText: string): Comparison {
  const before = parse(beforeText), after = parse(afterText)
  const partner = alignClauses(before, after), moved = movedClauses(partner)
  const taken = new Map<number, number>()
  partner.forEach((j, i) => { if (j >= 0) taken.set(j, i) })
  const newNumber = new Map<string, string | null>()
  before.forEach((c, i) => { if (c.number) newNumber.set(c.number, partner[i]! >= 0 ? after[partner[i]!]!.number : null) })

  const changes: Change[] = []
  const add = (old: Clause | null, fresh: Clause | null, isMoved = false) => {
    const left = old?.paragraphs ?? [], right = fresh?.paragraphs ?? []
    const pairs = alignParagraphs(left, right).map(([i, j]): ParagraphPair => {
      const a = i === null ? null : left[i]!, b = j === null ? null : right[j]!
      const x = unnumbered(a ?? ''), y = unnumbered(b ?? '')
      return { before: a, after: b, beforeNumber: (a ?? '').slice(0, (a ?? '').length - x.length), afterNumber: (b ?? '').slice(0, (b ?? '').length - y.length),
        pieces: a === null ? [{ type: 'added', text: y }] : b === null ? [{ type: 'removed', text: x }] : wordDiff(x, y) }
    })
    if (old?.title !== fresh?.title) pairs.unshift({ before: old?.title ?? null, after: fresh?.title ?? null, beforeNumber: '', afterNumber: '', pieces: wordDiff(old?.title ?? '', fresh?.title ?? '') })

    const staleReferences: Change['staleReferences'] = []
    const found: FactChange[] = []
    if (old && fresh) {
      for (const pair of pairs) for (const f of factChanges(unnumbered(pair.before ?? ''), unnumbered(pair.after ?? ''))) {
        // "Điều 7" that became "Điều 8" because clause 7 is now clause 8 is a correct update, not a change.
        const a = f.before?.match(/\d+[a-z]?/i)?.[0], b = f.after?.match(/\d+[a-z]?/i)?.[0]
        if (f.kind === 'reference' && a && b && newNumber.get(a) === b) continue
        found.push(f)
      }
      const oldReferences = new Set([...clauseText(old).matchAll(CLAUSE_REFERENCE)].map((m) => m[2]!))
      for (const m of clauseText(fresh).matchAll(CLAUSE_REFERENCE)) {
        const now = newNumber.get(m[2]!)
        if (oldReferences.has(m[2]!) && now !== undefined && now !== m[2]) staleReferences.push({ text: m[0], meant: now ?? '' })
      }
    }
    const facts = found.filter((f) => !(f.kind === 'reference' && staleReferences.some((s) => s.text === f.after)))
    const renumbered = !!old && !!fresh && old.number !== fresh.number
    // A reference that follows a renumbered clause is the same reference.
    const updated = (text: string) => text.replace(CLAUSE_REFERENCE, (all, word: string, n: string) => (newNumber.get(n) ? `${word} ${newNumber.get(n)}` : all))
    const sameWords = !!old && !!fresh && pairs.every((p) => bare(p.before ?? '') === bare(p.after ?? '') || bare(updated(p.before ?? '')) === bare(p.after ?? ''))
    const unchanged = sameWords && pairs.every((p) => p.before === p.after) && !renumbered && !isMoved
    const level: Level = !old || !fresh || facts.length || staleReferences.length ? 'check' : unchanged ? 'same' : sameWords ? 'format' : 'wording'
    changes.push({ id: `${old?.index ?? 'x'}-${fresh?.index ?? 'x'}`, before: old, after: fresh, level, moved: isMoved, renumbered, facts, staleReferences, paragraphs: pairs })
  }

  // Reading order of the new version, with removed clauses where they used to be.
  const removedAfter = new Map<number, number[]>()
  let last = -1
  partner.forEach((j, i) => { if (j >= 0) { if (!moved.has(i)) last = j } else removedAfter.set(last, [...(removedAfter.get(last) ?? []), i]) })
  for (const i of removedAfter.get(-1) ?? []) add(before[i]!, null)
  after.forEach((clause, j) => {
    const i = taken.get(j)
    add(i === undefined ? null : before[i]!, clause, i !== undefined && moved.has(i))
    for (const r of removedAfter.get(j) ?? []) add(before[r]!, null)
  })
  return { before, after, changes }
}
