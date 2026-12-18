/** Pairs clauses by what they say, so that renumbering or moving a clause does not hide its changes. */
import { clauseText, type Clause } from './parse'

export function words(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

type Vector = Map<string, number>

export function vectors(groups: string[][]): Vector[][] {
  const bags = groups.map((texts) => texts.map((text) => {
    const bag: Vector = new Map(), w = words(text)
    w.forEach((x, i) => { for (const t of i ? [x, `${w[i - 1]} ${x}`] : [x]) bag.set(t, (bag.get(t) ?? 0) + 1) })
    return bag
  }))
  const seen = new Map<string, number>(), all = bags.flat()
  for (const bag of all) for (const t of bag.keys()) seen.set(t, (seen.get(t) ?? 0) + 1)
  return bags.map((group) => group.map((bag) => {
    let norm = 0
    for (const [t, n] of bag) { const v = (1 + Math.log(n)) * Math.log(1 + all.length / seen.get(t)!); bag.set(t, v); norm += v * v }
    for (const [t, v] of bag) bag.set(t, v / Math.sqrt(norm))
    return bag
  }))
}

export function cosine(a: Vector, b: Vector): number {
  if (a.size > b.size) return cosine(b, a)
  let sum = 0
  for (const [t, v] of a) sum += v * (b.get(t) ?? 0)
  return sum
}

/** Hungarian algorithm: the one-to-one pairing with the highest total score. Returns the column for each row. */
export function assign(score: number[][]): number[] {
  const rows = score.length, columns = score[0]?.length ?? 0
  if (!rows || !columns) return new Array(rows).fill(-1)
  const n = Math.max(rows, columns)
  const cost = (i: number, j: number) => -(score[i]?.[j] ?? 0)
  const u = new Float64Array(n + 1), v = new Float64Array(n + 1), p = new Int32Array(n + 1), way = new Int32Array(n + 1)
  for (let i = 1; i <= n; i++) {
    p[0] = i
    let j0 = 0
    const least = new Float64Array(n + 1).fill(Infinity), done = new Uint8Array(n + 1)
    do {
      done[j0] = 1
      const i0 = p[j0]!
      let delta = Infinity, j1 = 0
      for (let j = 1; j <= n; j++) if (!done[j]) {
        const c = cost(i0 - 1, j - 1) - u[i0]! - v[j]!
        if (c < least[j]!) { least[j] = c; way[j] = j0 }
        if (least[j]! < delta) { delta = least[j]!; j1 = j }
      }
      for (let j = 0; j <= n; j++) if (done[j]) { u[p[j]!]! += delta; v[j]! -= delta } else least[j]! -= delta
      j0 = j1
    } while (p[j0] !== 0)
    do { const j1 = way[j0]!; p[j0] = p[j1]!; j0 = j1 } while (j0)
  }
  const out = new Array<number>(rows).fill(-1)
  for (let j = 1; j <= columns; j++) if (p[j]! <= rows) out[p[j]! - 1] = j - 1
  return out
}

export const MATCH_LIMIT = 0.3

export function alignClauses(before: Clause[], after: Clause[]): number[] {
  const [left, right] = vectors([before.map(clauseText), after.map(clauseText)]) as [Vector[], Vector[]]
  const same = (a: string, b: string) => a !== '' && words(a).join(' ') === words(b).join(' ')
  const score = before.map((a, i) => after.map((b, j) => {
    const content = cosine(left[i]!, right[j]!)
    if (!a.label && !b.label) return Math.max(content, 0.5) // the opening text has no heading in either version
    // The title and number only settle close calls. Content decides.
    return content + (same(a.title, b.title) ? 0.2 : 0) + (a.number && a.number === b.number ? 0.03 : 0)
  }))
  return assign(score).map((j, i) => (j >= 0 && score[i]![j]! >= MATCH_LIMIT ? j : -1))
}

/** Pairs paragraphs inside a clause, keeping their order. null means there is no partner. */
export function alignParagraphs(before: string[], after: string[]): [number | null, number | null][] {
  const [left, right] = vectors([before, after]) as [Vector[], Vector[]]
  const n = before.length, m = after.length
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1))
  const gain = (i: number, j: number) => { const s = before[i] === after[j] ? 1 : cosine(left[i]!, right[j]!); return s >= 0.25 ? s : -1 }
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, best[i + 1]![j + 1]! + gain(i, j))
  const out: [number | null, number | null][] = []
  let i = 0, j = 0
  while (i < n && j < m) {
    const g = gain(i, j)
    if (g > 0 && best[i]![j] === best[i + 1]![j + 1]! + g) out.push([i++, j++])
    else if (best[i]![j] === best[i + 1]![j]) out.push([i++, null])
    else out.push([null, j++])
  }
  while (i < n) out.push([i++, null])
  while (j < m) out.push([null, j++])
  return out
}
