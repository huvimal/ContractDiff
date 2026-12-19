import { readFileSync } from 'node:fs'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { glyphs, layout, type Glyph, type Line } from '../src/pdfText'
import { joinLines } from '../src/read'

describe('PDF text', () => {
  it('reads Vietnamese letters that come from a second font in their place', async () => {
    const pdf = await getDocument({ data: new Uint8Array(readFileSync('tests/fixtures/after.pdf')) }).promise
    const lines: Line[] = []
    for (let n = 1; n <= pdf.numPages; n++) lines.push(...layout(await glyphs((await pdf.getPage(n)) as never, OPS)))
    expect(joinLines(lines)).toBe(readFileSync('src/samples/after.txt', 'utf8').trim())
  })
  it('orders glyphs by position and finds word gaps', () => {
    const g = (text: string, x: number, y = 0): Glyph => ({ text, x, y, width: 5, size: 10 })
    expect(layout([g('b', 5), g('c', 14), g('a', 0), g('2', 0, -12), g('1', 5, 0.5 - 12)]).map((l) => l.text)).toEqual(['ab c', '21'])
  })
})

describe('joinLines', () => {
  it('joins wrapped lines, keeps new items apart and drops page numbers', () => {
    const line = (text: string, full = false) => ({ text, full })
    expect(joinLines([line('Điều 1. Giá'), line('Bên A trả tiền trong', true), line('Trang 2'), line('vòng 30 ngày theo', true), line('Điều 5 của hợp đồng.', true), line('1.2. Bên B giao hàng.'), line('3/10')]))
      .toBe('Điều 1. Giá\nBên A trả tiền trong vòng 30 ngày theo Điều 5 của hợp đồng.\n1.2. Bên B giao hàng.')
  })
})
