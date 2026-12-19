/** Finds the parts of a sentence that decide what it costs, when it is due and who must do it. */

export type FactKind = 'money' | 'percent' | 'duration' | 'date' | 'quantity' | 'limit' | 'duty' | 'party' | 'reference'

export interface Fact {
  kind: FactKind
  /** Comparable form: the same for "500 triệu đồng" and "500.000.000 đồng". */
  value: string
  text: string
  start: number
}

const NUMBER = String.raw`\d+(?:[.,]\d+)*`
// JavaScript's \b does not know Vietnamese letters.
const B = String.raw`(?<![\p{L}\p{N}])`
const E = String.raw`(?![\p{L}\p{N}])`

/** 1.250.000 and 1,250,000 are thousands. 2,5 and 2.5 are decimals. */
export function toNumber(text: string): number {
  if (/^\d{1,3}([.,])\d{3}(?:\1\d{3})*$/.test(text)) return Number(text.replace(/[.,]/g, ''))
  const both = /^(\d{1,3}(?:[.,]\d{3})*)([.,])(\d{1,2})$/.exec(text)
  if (both && both[1]!.length > 3) return Number(`${both[1]!.replace(/[.,]/g, '')}.${both[3]}`)
  return Number(text.replace(',', '.'))
}

const SCALE: Record<string, number> = { nghìn: 1e3, ngàn: 1e3, thousand: 1e3, triệu: 1e6, million: 1e6, tỷ: 1e9, tỉ: 1e9, billion: 1e9 }
const UNIT: Record<string, string> = {
  giờ: 'hour', hour: 'hour', hours: 'hour', ngày: 'day', day: 'day', days: 'day', tuần: 'week', week: 'week', weeks: 'week',
  tháng: 'month', month: 'month', months: 'month', năm: 'year', year: 'year', years: 'year',
}
const DUTY: [string, RegExp][] = [
  ['must not', new RegExp(`${B}(?:không được|không có quyền|nghiêm cấm|cấm|shall not|must not|may not)${E}`, 'giu')],
  ['must', new RegExp(`${B}(?:phải|có nghĩa vụ|có trách nhiệm|bắt buộc|shall|must)${E}`, 'giu')],
  ['may', new RegExp(`${B}(?:có thể|được quyền|có quyền|được phép|may)${E}`, 'giu')],
  ['not', new RegExp(`${B}(?:không|chưa|not|no)${E}`, 'giu')],
  ['except', new RegExp(`${B}(?:trừ trường hợp|trừ khi|ngoại trừ|unless|except)${E}`, 'giu')],
  ['only', new RegExp(`${B}(?:chỉ|only)${E}`, 'giu')],
]
const LIMIT: [string, RegExp][] = [
  ['at most', new RegExp(`${B}(?:tối đa|không quá|nhiều nhất|không vượt quá|at most|up to|no more than|maximum)${E}`, 'giu')],
  ['at least', new RegExp(`${B}(?:tối thiểu|ít nhất|không dưới|at least|no less than|minimum)${E}`, 'giu')],
  ['before', new RegExp(`${B}(?:trước|before|prior to)${E}`, 'giu')],
  ['after', new RegExp(`${B}(?:sau|after)${E}`, 'giu')],
]
const PARTY = new RegExp(`${B}(?:bên [a-d]|bên thuê|bên cho thuê|bên vận chuyển|bên mua|bên bán|người lao động|người sử dụng lao động|party [a-d]|the (?:buyer|seller|lessor|lessee|employer|employee|carrier|customer|supplier))${E}`, 'giu')

export function facts(text: string): Fact[] {
  const found: Fact[] = []
  const used = new Uint8Array(text.length)
  const take = (kind: FactKind, value: string, match: RegExpExecArray) => {
    const end = match.index + match[0].length
    for (let i = match.index; i < end; i++) if (used[i]) return
    used.fill(1, match.index, end)
    found.push({ kind, value, text: match[0], start: match.index })
  }
  const each = (pattern: RegExp, use: (m: RegExpExecArray) => void) => { for (const m of text.matchAll(pattern)) use(m as RegExpExecArray) }

  each(new RegExp(`${B}(?:Điều|khoản|điểm|Article|Clause|Section)\\s+(?:\\d+[a-z]?(?:\\.\\d+)*|[a-zđ](?=\\s+khoản))${E}`, 'giu'), (m) => take('reference', m[0].toLowerCase().replace(/\s+/g, ' '), m))
  each(new RegExp(`${B}(?:ngày\\s+)?(\\d{1,2})\\s*[/.-]\\s*(\\d{1,2})\\s*[/.-]\\s*(\\d{4})${E}`, 'giu'), (m) => take('date', `${m[3]}-${+m[2]!}-${+m[1]!}`, m))
  each(new RegExp(`${B}ngày\\s+(\\d{1,2})\\s+tháng\\s+(\\d{1,2})\\s+năm\\s+(\\d{4})${E}`, 'giu'), (m) => take('date', `${m[3]}-${+m[2]!}-${+m[1]!}`, m))
  each(new RegExp(`${B}(${NUMBER})\\s*(%|phần trăm|per ?cent)(?:\\s*(?:/|một|mỗi|per)\\s*(ngày|tháng|năm|day|month|year))?`, 'giu'), (m) => take('percent', `${toNumber(m[1]!)}%${m[3] ? '/' + UNIT[m[3].toLowerCase()] : ''}`, m))
  each(new RegExp(`${B}(${NUMBER})\\s*(nghìn|ngàn|triệu|tỷ|tỉ|thousand|million|billion)?\\s*(đồng|vnđ|vnd|đ|usd|dollars?|euros?|eur)${E}`, 'giu'), (m) => take('money', money(m[1]!, m[2], m[3]!), m))
  each(new RegExp(`${B}(?:(usd|vnd|eur)\\s*|(\\$|€)\\s*)(${NUMBER})(?:\\s*(thousand|million|billion))?${E}`, 'giu'), (m) => take('money', money(m[3]!, m[4], m[1] ?? (m[2] === '$' ? 'usd' : 'eur')), m))
  each(new RegExp(`(?<![\\p{N}$€.,])(${NUMBER})\\s*(nghìn|ngàn|triệu|tỷ|tỉ)${E}`, 'giu'), (m) => take('money', money(m[1]!, m[2], 'đồng'), m))
  each(new RegExp(`${B}(${NUMBER})\\s*\\)?\\s*(?:(?:calendar|business|working)\\s+)?(giờ|ngày|tuần|tháng|năm|hours?|days?|weeks?|months?|years?)(\\s+làm việc)?${E}`, 'giu'), (m) =>
    take('duration', `${toNumber(m[1]!)} ${UNIT[m[2]!.toLowerCase()]}${m[3] || /business|working/i.test(m[0]) ? ' (working)' : ''}`, m))
  each(PARTY, (m) => take('party', m[0].toLowerCase(), m))
  for (const [value, pattern] of LIMIT) each(pattern, (m) => take('limit', value, m))
  for (const [value, pattern] of DUTY) each(pattern, (m) => take('duty', value, m))
  each(new RegExp(`(?<![\\p{L}\\p{N}.,/])(${NUMBER})(?![\\p{L}\\p{N}/])`, 'giu'), (m) => take('quantity', String(toNumber(m[1]!)), m))
  return found.sort((a, b) => a.start - b.start)
}

function money(number: string, scale: string | undefined, currency: string): string {
  const unit = /usd|dollar/i.test(currency) ? 'USD' : /eur/i.test(currency) ? 'EUR' : 'VND'
  return `${toNumber(number) * (scale ? SCALE[scale.toLowerCase()]! : 1)} ${unit}`
}

export interface FactChange { kind: FactKind; before: string | null; after: string | null }

/** Facts that appear on one side only, paired in reading order. */
export function factChanges(before: string, after: string): FactChange[] {
  const left = facts(before), right = facts(after)
  const changes: (FactChange & { at: number })[] = []
  for (const kind of ['money', 'percent', 'duration', 'date', 'limit', 'duty', 'party', 'quantity', 'reference'] as FactKind[]) {
    const spare = new Map<string, number>()
    for (const f of right) if (f.kind === kind) spare.set(f.value, (spare.get(f.value) ?? 0) + 1)
    const gone = left.filter((f) => { if (f.kind !== kind) return false; const n = spare.get(f.value) ?? 0; if (n) spare.set(f.value, n - 1); return !n })
    const kept = new Map<string, number>()
    for (const f of left) if (f.kind === kind) kept.set(f.value, (kept.get(f.value) ?? 0) + 1)
    const fresh = right.filter((f) => { if (f.kind !== kind) return false; const n = kept.get(f.value) ?? 0; if (n) kept.set(f.value, n - 1); return !n })
    for (let i = 0; i < Math.max(gone.length, fresh.length); i++)
      changes.push({ kind, before: gone[i]?.text ?? null, after: fresh[i]?.text ?? null, at: gone[i]?.start ?? fresh[i]!.start })
  }
  return changes.map(({ at: _, ...change }) => change)
}
