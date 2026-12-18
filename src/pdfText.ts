/**
 * Text of a PDF page, rebuilt from the position of every glyph.
 *
 * Vietnamese PDFs often take plain letters from one font and letters such as "ợ" from another. Read in file order,
 * "HỢP ĐỒNG" then comes out as "H P Đ NG Ợ Ồ". Sorting glyphs by where they stand on the page gives the text a reader sees.
 */
export interface Glyph { x: number; y: number; width: number; size: number; text: string }
type Matrix = [number, number, number, number, number, number]

interface PdfPage {
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }>
  commonObjs: { get(name: string): unknown; has(name: string): boolean }
}

const times = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

export async function glyphs(page: PdfPage, OPS: Record<string, number>): Promise<Glyph[]> {
  const { fnArray, argsArray } = await page.getOperatorList()
  const out: Glyph[] = []
  type State = { ctm: Matrix; size: number; charSpace: number; wordSpace: number; scale: number; leading: number; rise: number; unit: number }
  let s: State = { ctm: IDENTITY, size: 1, charSpace: 0, wordSpace: 0, scale: 1, leading: 0, rise: 0, unit: 0.001 }
  let line: Matrix = IDENTITY, at: Matrix = IDENTITY
  const stack: State[] = []
  const move = (x: number, y: number) => { line = times(line, [1, 0, 0, 1, x, y]); at = line }
  const show = (items: (number | null | { unicode?: string; width?: number; isSpace?: boolean })[]) => {
    for (const g of items) {
      if (typeof g === 'number') { at = times(at, [1, 0, 0, 1, (-g / 1000) * s.size * s.scale, 0]); continue }
      if (!g) continue
      const advance = ((g.width ?? 0) * s.unit * s.size + s.charSpace + (g.isSpace ? s.wordSpace : 0)) * s.scale
      const m = times(s.ctm, at), start = times(m, [1, 0, 0, 1, 0, s.rise]), end = times(m, [1, 0, 0, 1, advance, s.rise])
      // Rotated text, such as a watermark, is left out.
      if (g.unicode && Math.abs(m[1]) < Math.abs(m[0]) * 0.1) out.push({ x: start[4], y: start[5], width: end[4] - start[4], size: s.size * Math.hypot(m[2], m[3]), text: g.unicode })
      at = times(at, [1, 0, 0, 1, advance, 0])
    }
  }
  fnArray.forEach((fn, i) => {
    const a = argsArray[i] as never as number[]
    switch (fn) {
      case OPS.save: stack.push({ ...s }); break
      case OPS.restore: s = stack.pop() ?? s; break
      case OPS.transform: s.ctm = times(s.ctm, Array.from(a) as Matrix); break
      case OPS.paintFormXObjectBegin: stack.push({ ...s }); if (a?.[0]) s.ctm = times(s.ctm, Array.from(a[0] as never as number[]) as Matrix); break
      case OPS.paintFormXObjectEnd: s = stack.pop() ?? s; break
      case OPS.beginText: line = at = IDENTITY; break
      case OPS.setCharSpacing: s.charSpace = a[0]!; break
      case OPS.setWordSpacing: s.wordSpace = a[0]!; break
      case OPS.setHScale: s.scale = a[0]! / 100; break
      case OPS.setLeading: s.leading = -a[0]!; break
      case OPS.setTextRise: s.rise = a[0]!; break
      case OPS.setFont: {
        const name = a[0] as never as string, font = page.commonObjs.has(name) ? (page.commonObjs.get(name) as { fontMatrix?: number[] }) : null
        s.size = a[1]!; s.unit = font?.fontMatrix?.[0] ?? 0.001
        break
      }
      case OPS.setTextMatrix: line = at = Array.from(a.length === 1 ? (a[0] as never as number[]) : a) as Matrix; break
      case OPS.moveText: move(a[0]!, a[1]!); break
      case OPS.setLeadingMoveText: s.leading = a[1]!; move(a[0]!, a[1]!); break
      case OPS.nextLine: move(0, s.leading); break
      case OPS.showText: show(a[0] as never); break
      case OPS.nextLineShowText: move(0, s.leading); show(a[0] as never); break
    }
  })
  return out
}

/** Groups glyphs into lines from top to bottom and puts spaces where there are gaps. */
export interface Line { text: string; /** The line runs to the right margin, so its sentence may go on below. */ full: boolean }

export function layout(all: Glyph[]): Line[] {
  const margin = all.reduce((most, g) => Math.max(most, g.x + g.width), 0), left = all.reduce((least, g) => Math.min(least, g.x), Infinity)
  const lines: { y: number; size: number; items: Glyph[] }[] = []
  for (const g of [...all].sort((a, b) => b.y - a.y)) {
    const line = lines.find((l) => Math.abs(l.y - g.y) < Math.max(l.size, g.size) * 0.35)
    if (line) line.items.push(g)
    else lines.push({ y: g.y, size: g.size, items: [g] })
  }
  return lines.map(({ items }) => {
    let text = '', end: number | null = null
    for (const g of items.sort((a, b) => a.x - b.x)) {
      if (end !== null && g.x - end > g.size * 0.18) text += ' '
      text += g.text
      end = g.x + g.width
    }
    return { text: text.normalize('NFC').replace(/\s+/g, ' ').trim(), full: (end ?? 0) - left > (margin - left) * 0.8 }
  }).filter((l) => l.text)
}
