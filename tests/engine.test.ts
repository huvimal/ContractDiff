import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { alignParagraphs, assign } from '../src/engine/align'
import { compare, wordDiff, type Change } from '../src/engine/compare'
import { factChanges, facts, toNumber } from '../src/engine/facts'
import { parse } from '../src/engine/parse'

const values = (text: string) => facts(text).map((f) => `${f.kind}:${f.value}`)
const contract = (...clauses: string[]) => clauses.map((c, i) => `Điều ${i + 1}. ${c}`).join('\n')

describe('parse', () => {
  it('splits named headings and keeps the opening text', () => {
    const c = parse('HỢP ĐỒNG\nĐiều 1. Giá\nGiá là 5 đồng.\nĐIỀU 2: Thời hạn\nMột năm.')
    expect(c.map((x) => [x.number, x.title, x.paragraphs.length])).toEqual([['', '', 1], ['1', 'Giá', 1], ['2', 'Thời hạn', 1]])
  })
  it('does not treat a reference at the start of a line as a heading', () => {
    expect(parse('Điều 1. A\nĐiều 5 của Hợp đồng này được áp dụng.')).toHaveLength(1)
  })
  it('falls back to plain numbers, and to one block of text', () => {
    expect(parse('1. Price\nFive.\n2. Term\nOne year.')).toHaveLength(2)
    expect(parse('Chỉ có một đoạn văn.')).toHaveLength(1)
    expect(parse('')).toEqual([])
  })
})

describe('facts', () => {
  it('reads numbers the Vietnamese and English way', () => {
    expect(['1.250.000', '1,250,000', '2,5', '0,05', '1,250.50', '20'].map(toNumber)).toEqual([1250000, 1250000, 2.5, 0.05, 1250.5, 20])
  })
  it('treats different ways of writing one amount as equal', () => {
    expect(values('500 triệu đồng')).toEqual(values('500.000.000 VND'))
    expect(values('USD 5,000')).toEqual(values('5.000 đô la'.replace('đô la', 'usd')))
    expect(values('ngày 1 tháng 2 năm 2027')).toEqual(values('01/02/2027'))
    expect(values('ba mươi (30) ngày')).toEqual(['duration:30 day'])
  })
  it('separates working days from calendar days', () => {
    expect(factChanges('trong 15 ngày', 'trong 15 ngày làm việc')).toEqual([{ kind: 'duration', before: '15 ngày', after: '15 ngày làm việc' }])
  })
  it('sees duties, negations and parties', () => {
    expect(values('Bên B phải báo trước')).toEqual(['party:bên b', 'duty:must', 'limit:before'])
    expect(factChanges('Bên B không được giao lại', 'Bên B có thể giao lại')).toEqual([{ kind: 'duty', before: 'không được', after: 'có thể' }])
    expect(factChanges('The Buyer shall pay', 'The Seller shall pay')[0]).toMatchObject({ kind: 'party', before: 'The Buyer', after: 'The Seller' })
  })
  it('does not see words inside other words', () => {
    expect(values('không gian, chỉnh sửa, phảinh')).toEqual(['duty:not'])
  })
})

describe('align', () => {
  it('finds the best pairing overall, not the first good one', () => {
    expect(assign([[0.9, 0.8], [0.85, 0.1]])).toEqual([1, 0])
    expect(assign([[0.1, 0.9, 0.2]])).toEqual([1])
    expect(assign([[0.5], [0.9]])).toEqual([-1, 0])
    expect(assign([])).toEqual([])
  })
  it('keeps paragraph order', () => {
    expect(alignParagraphs(['một hai ba', 'bốn năm sáu'], ['mới thêm vào', 'một hai ba', 'bốn năm bảy'])).toEqual([[null, 0], [0, 1], [1, 2]])
  })
})

describe('wordDiff', () => {
  it('rebuilds both versions exactly', () => {
    for (const [a, b] of [['Trong vòng 15 ngày.', 'Trong vòng 30 ngày làm việc.'], ['a b c', 'c b a'], ['', 'x'], ['Bên A phải trả', 'Bên A trả']] as const) {
      const pieces = wordDiff(a, b), join = (skip: string) => pieces.filter((p) => p.type !== skip).map((p) => p.text).join('').replace(/\s+/g, ' ').trim()
      expect(join('added')).toBe(a)
      expect(join('removed')).toBe(b)
    }
  })
})

describe('compare', () => {
  const A = 'Cước phí\nCước là 45.000.000 đồng mỗi chuyến.', B = 'Bảo mật\nHai bên giữ bí mật thông tin khách hàng.', C = 'Bồi thường\nBên B bồi thường hàng hóa bị hư hỏng.'
  it('follows a clause through renumbering', () => {
    const r = compare(contract(A, B, C), contract('Điều khoản mới\nNội dung hoàn toàn khác về phạt vi phạm.', A.replace('45.000.000', '54.000.000'), B, C))
    expect(r.changes.map((c) => [c.before?.number ?? null, c.after!.number, c.level])).toEqual([[null, '1', 'check'], ['1', '2', 'check'], ['2', '3', 'format'], ['3', '4', 'format']])
    expect(r.changes[1]!.facts).toEqual([{ kind: 'money', before: '45.000.000 đồng', after: '54.000.000 đồng' }])
  })
  it('marks a moved clause once', () => {
    const r = compare(contract(A, B, C), contract(C, A, B))
    expect(r.changes.filter((c) => c.moved).map((c) => c.before!.number)).toEqual(['3'])
  })
  it('ignores formatting', () => {
    const r = compare(contract(A, B), contract(A.toUpperCase().replace('45.000.000', '45 triệu'), B.replace('.', ';')))
    expect(r.changes.map((c) => c.level)).not.toContain('check')
  })
  it('warns about references that were not updated, and accepts those that were', () => {
    const before = contract(A, C, 'Chấm dứt\nNghĩa vụ theo Điều 2 vẫn còn hiệu lực sau khi chấm dứt.')
    const after = (ref: string) => contract(A, B, C, `Chấm dứt\nNghĩa vụ theo ${ref} vẫn còn hiệu lực sau khi chấm dứt.`)
    expect(compare(before, after('Điều 2')).changes.at(-1)!.staleReferences).toEqual([{ text: 'Điều 2', meant: '3' }])
    expect(compare(before, after('Điều 3')).changes.at(-1)).toMatchObject({ level: 'format', staleReferences: [] })
  })
  it('finds every planted change in the sample and nothing else', () => {
    const r = compare(readFileSync('src/samples/before.txt', 'utf8'), readFileSync('src/samples/after.txt', 'utf8'))
    const check = r.changes.filter((c) => c.level === 'check')
    const name = (c: Change) => (c.after ?? c.before)!.title
    expect(check.map(name)).toEqual(['Cước phí', 'Điều chỉnh cước', 'Thanh toán', 'Trách nhiệm của Bên B', 'Bảo hiểm hàng hóa', 'Bồi thường', 'Chấm dứt hợp đồng'])
    expect(check.find((c) => name(c) === 'Cước phí')!.facts.some((f) => f.kind === 'money')).toBe(false)
    expect(check.find((c) => name(c) === 'Chấm dứt hợp đồng')!.staleReferences).toEqual([{ text: 'Điều 7', meant: '8' }])
    expect(r.changes.filter((c) => c.level === 'same').map(name)).toContain('Hiệu lực')
  })
})
