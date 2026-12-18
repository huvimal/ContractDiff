/**
 * Plants known edits in real legal text and checks what the engine reports.
 *
 *   npm run bench
 *
 * Text: articles of Vietnam's Labor Code (official texts are not copyrighted). Each test takes 25 articles, makes up to 8 edits
 * that change the meaning and 8 that only change the form, then renumbers everything.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { diffLines } from 'diff'
import { words } from '../src/engine/align'
import { compare } from '../src/engine/compare'

interface Article { id: number; title: string; paragraphs: string[] }
interface Edit { kind: string; article: number; real: boolean }

const PAIRS = 100, SIZE = 25, EDITS = 8
const source: Article[] = readFileSync('bench/data/labor_code.jsonl', 'utf8').trim().split('\n').map((line) => JSON.parse(line)).map((a) => ({
  id: a.number, title: a.title, paragraphs: a.clauses.flatMap((c: { clause: string | null; text: string }) => `${c.clause ? c.clause + '. ' : ''}${c.text}`.split('\n')),
}))

function random(seed: number) { // mulberry32
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** Replace one match of a pattern in an article. Returns false if there is none. */
function swap(a: Article, rng: () => number, pattern: RegExp, use: (m: RegExpExecArray) => string): boolean {
  const places = a.paragraphs.flatMap((p, i) => [...p.matchAll(pattern)].map((m) => ({ i, m: m as RegExpExecArray })))
  if (!places.length) return false
  const { i, m } = places[Math.floor(rng() * places.length)]!
  a.paragraphs[i] = a.paragraphs[i]!.slice(0, m.index) + use(m) + a.paragraphs[i]!.slice(m.index + m[0].length)
  return true
}

const REAL: Record<string, (a: Article, rng: () => number) => boolean> = {
  'number changed': (a, rng) => swap(a, rng, /(?<![\p{L}\p{N}.,/])\d{1,3}(?= (?:giờ|ngày|tháng|năm|tuần|%))/gu, (m) => String(+m[0] + 1 + Math.floor(rng() * 9))),
  'duty weakened': (a, rng) => swap(a, rng, /(?<!\p{L})phải(?!\p{L})/gu, () => 'có thể'),
  'negation dropped': (a, rng) => swap(a, rng, /(?<!\p{L})không (?=được)/gu, () => ''),
  'limit reversed': (a, rng) => swap(a, rng, /(?<!\p{L})(?:ít nhất|tối thiểu|tối đa|trước|sau)(?!\p{L})/gu, (m) => ({ 'ít nhất': 'nhiều nhất', 'tối thiểu': 'tối đa', 'tối đa': 'tối thiểu', trước: 'sau', sau: 'trước' })[m[0]]!),
  'party swapped': (a, rng) => swap(a, rng, /(?<!\p{L})[Nn]gười (?:sử dụng )?lao động(?!\p{L})/gu, (m) => (/sử dụng/.test(m[0]) ? m[0].replace('sử dụng ', '') : m[0].replace(' lao động', ' sử dụng lao động'))),
}
/** Changes of meaning that no rule looks for. They must at least be shown as a wording change. */
const WORDS: [RegExp, string][] = [[/(?<!\p{L})toàn bộ(?!\p{L})/gu, 'một phần'], [/(?<!\p{L})bằng văn bản(?!\p{L})/gu, 'bằng lời nói'], [/(?<!\p{L})trực tiếp(?!\p{L})/gu, 'gián tiếp'], [/(?<!\p{L})hợp pháp(?!\p{L})/gu, 'phù hợp'], [/(?<!\p{L})đồng ý(?!\p{L})/gu, 'biết'], [/(?<!\p{L})đầy đủ(?!\p{L})/gu, 'cơ bản']]
const OTHER: typeof REAL = { 'other words': (a, rng) => { const [from, to] = WORDS[Math.floor(rng() * WORDS.length)]!; return swap(a, rng, from, () => to) } }
const FORM: Record<string, (a: Article, rng: () => number) => boolean> = {
  'title in capitals': (a) => { a.title = a.title.toUpperCase(); return true },
  'number also in words': (a, rng) => swap(a, rng, /(?<![\p{L}\p{N}.,/])(?:15|30|45) ngày/gu, (m) => ({ 15: 'mười lăm', 30: 'ba mươi', 45: 'bốn mươi lăm' })[m[0].slice(0, 2)] + ` (${m[0].slice(0, 2)}) ngày`),
  'punctuation': (a, rng) => swap(a, rng, /;(?=\s|$)/g, () => ','),
  'extra spaces': (a, rng) => swap(a, rng, / /g, () => '  '),
  'bullet style': (a, rng) => swap(a, rng, /^(\d+)\. /g, (m) => `${m[1]}) `),
}

const write = (articles: Article[]) => articles.map((a, i) => `Điều ${i + 1}. ${a.title}\n${a.paragraphs.join('\n')}`).join('\n')
const pick = <T>(list: T[], rng: () => number) => list[Math.floor(rng() * list.length)]!

function makePair(seed: number) {
  const rng = random(seed), start = Math.floor(rng() * (source.length - SIZE - 1))
  const before = source.slice(start, start + SIZE)
  let after = structuredClone(before)
  const edits: Edit[] = [], touched = new Set<number>()
  const apply = (set: typeof REAL, real: boolean, count: number) => {
    for (let tries = 0; count && tries < 400; tries++) {
      const kind = pick(Object.keys(set), rng), a = pick(after, rng)
      if (touched.has(a.id) || !set[kind]!(a, rng)) continue
      touched.add(a.id); edits.push({ kind, article: a.id, real }); count--
    }
  }
  apply(REAL, true, EDITS - 3); apply(OTHER, true, 1); apply(FORM, false, EDITS)
  const free = () => pick(after.filter((a) => !touched.has(a.id) && before.some((b) => b.id === a.id)), rng)
  const gone = free(); touched.add(gone.id); after = after.filter((a) => a !== gone); edits.push({ kind: 'clause removed', article: gone.id, real: true })
  const outside = source[(start + SIZE + 20 + Math.floor(rng() * 100)) % source.length]!
  if (!before.some((a) => a.id === outside.id)) { after.splice(1 + Math.floor(rng() * (after.length - 1)), 0, structuredClone(outside)); edits.push({ kind: 'clause added', article: outside.id, real: true }) }
  const carried = free(); touched.add(carried.id); after = after.filter((a) => a !== carried); after.splice(Math.floor(rng() * after.length), 0, carried); edits.push({ kind: 'clause moved', article: carried.id, real: false })
  return { before, after, edits }
}

const tally = () => ({ found: 0, total: 0 })
const byKind = new Map<string, ReturnType<typeof tally>>(), formAlarms = new Map<string, ReturnType<typeof tally>>()
const pairing = { content: 0, number: 0, title: 0, total: 0 }
let quiet = 0, quietAlarms = 0, shown = 0, lineShown = 0, all = 0, milliseconds = 0
const misses: string[] = [], alarms: string[] = []
const other = { check: 0, wording: 0, hidden: 0 }
for (let seed = 1; seed <= PAIRS; seed++) {
  const { before, after, edits } = makePair(seed), a = write(before), b = write(after)
  const started = performance.now(), result = compare(a, b)
  milliseconds += performance.now() - started
  const idBefore = (n: number) => before[n - 1]!.id, idAfter = (n: number) => after[n - 1]!.id
  const level = new Map(result.changes.map((c) => [c.before ? idBefore(+c.before.number) : idAfter(+c.after!.number), c]))
  for (const c of result.changes) if (c.before && c.after) {
    // The same article in both versions must be one pair.
    if (idBefore(+c.before.number) === idAfter(+c.after.number)) pairing.content++
  }
  before.forEach((x, i) => { if (!after.some((y) => y.id === x.id)) return; pairing.total++; if (after[i]?.id === x.id) pairing.number++; if (after.filter((y) => y.title === x.title).length === 1 && after.find((y) => y.title === x.title)!.id === x.id) pairing.title++ })
  for (const e of edits) {
    const c = level.get(e.article)
    if (e.kind === 'other words') { other[c?.level === 'check' ? 'check' : c?.level === 'wording' ? 'wording' : 'hidden']++; continue }
    if (!e.real && c?.level === 'check') alarms.push(`${e.kind}: ${c.facts.map((f) => `${f.kind} ${f.before} > ${f.after}`)} ${c.staleReferences.map((r) => r.text)}`)
    const table = e.real ? byKind : formAlarms
    const t = table.get(e.kind) ?? tally(); table.set(e.kind, t); t.total++
    if (c?.level === 'check') t.found++
    else if (e.real) misses.push(`${seed} ${e.kind} Điều ${e.article}: ${c?.level}`)
  }
  for (const x of before) if (!edits.some((e) => e.article === x.id)) { quiet++; const c = level.get(x.id); if (c?.level === 'check') { quietAlarms++; alarms.push(`untouched: ${c.facts.map((f) => `${f.kind} ${f.before} > ${f.after}`)} ${c.staleReferences.map((r) => r.text)}`) } }
  shown += result.changes.filter((c) => c.level === 'check').length; all += result.changes.length
  lineShown += diffLines(a, b).filter((p) => p.added || p.removed).reduce((n, p) => n + words(p.value).length, 0) / words(b).length
}
const percent = (n: number, d: number) => `${((100 * n) / d).toFixed(1)}%`
const rows = (m: typeof byKind) => [...m].sort().map(([k, t]) => `| ${k} | ${t.total} | ${t.found} | ${percent(t.found, t.total)} |`)
const total = (m: typeof byKind) => [...m.values()].reduce((s, t) => ({ found: s.found + t.found, total: s.total + t.total }), tally())
const R = total(byKind), F = total(formAlarms)
const report = `# Planted edits in legal text

${PAIRS} pairs of documents with ${SIZE} articles each, from the Labor Code. Seeds 1 to ${PAIRS}.

## Changes of meaning

| Edit | Planted | Put under "check" | Found |
|---|---:|---:|---:|
${rows(byKind).join('\n')}
| **All** | ${R.total} | ${R.found} | **${percent(R.found, R.total)}** |

Changes that no rule looks for, such as "in writing" becoming "verbally": ${other.check + other.wording + other.hidden} planted, ${other.wording} shown as a wording change, ${other.check} put under "check" for another reason, ${other.hidden} hidden.

## Changes of form only

These should not be under "check".

| Edit | Planted | Put under "check" | False alarms |
|---|---:|---:|---:|
${rows(formAlarms).join('\n')}
| **All** | ${F.total} | ${F.found} | **${percent(F.found, F.total)}** |

Articles without any edit, only renumbered: ${quietAlarms} of ${quiet} were put under "check".

## Pairing the same article in both versions

| Method | Right |
|---|---:|
| By content (this tool) | ${percent(pairing.content, pairing.total)} |
| By identical title | ${percent(pairing.title, pairing.total)} |
| By number | ${percent(pairing.number, pairing.total)} |

## Reading saved

The tool puts ${percent(shown, all)} of clauses under "check". A plain line comparison marks text equal to ${(100 * lineShown / PAIRS).toFixed(0)}% of the new document, counting both versions.

Mean time per pair: ${(milliseconds / PAIRS).toFixed(0)} ms.
`
mkdirSync('reports', { recursive: true })
writeFileSync('reports/benchmark.md', report)
console.log(report)
console.log([...misses.slice(0, 25), ...alarms].join('\n'))
if (R.found / R.total < 0.95 || F.found / F.total > 0.05) { console.error('Below the accepted level'); process.exit(1) }
