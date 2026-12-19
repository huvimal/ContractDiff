import { glyphs, layout, type Line } from './pdfText'

/** Text from a file. The parsers are large, so they load only when needed. */
export class ReadError extends Error { constructor(public reason: 'emptyFile' | 'badFile' | 'big') { super(reason) } }

export async function readFile(file: File): Promise<string> {
  if (file.size > 15 * 1024 * 1024) throw new ReadError('big')
  const name = file.name.toLowerCase()
  let text: string
  try {
    if (name.endsWith('.docx')) {
      const { default: mammoth } = await import('mammoth')
      text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value
    } else if (name.endsWith('.pdf')) text = await readPdf(await file.arrayBuffer())
    else if (name.endsWith('.txt') || file.type.startsWith('text/')) text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    else throw new ReadError('badFile')
  } catch (error) {
    throw error instanceof ReadError ? error : new ReadError('badFile')
  }
  if (!/\p{L}/u.test(text)) throw new ReadError('emptyFile')
  return text
}

async function readPdf(data: ArrayBuffer): Promise<string> {
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const task = pdf.getDocument({ data })
  const document = await task.promise
  const lines: Line[] = []
  for (let n = 1; n <= document.numPages; n++) {
    lines.push(...layout(await glyphs((await document.getPage(n)) as never, pdf.OPS)))
  }
  await task.destroy()
  return joinLines(lines)
}

/** A PDF breaks lines at the margin. Join a line to the one before it when that one was full and this one starts nothing new. */
export function joinLines(lines: Line[]): string {
  const out: string[] = []
  let open = false
  for (const { text, full } of lines) {
    if (/^(?:trang\s+|page\s+)?\d+(?:\s*\/\s*\d+)?$/i.test(text)) continue
    const starts = /^(?:(?:Điều|Article|Clause|Section)\s+\d+[A-Za-z]?\s*(?:[.:)]|$)|\d+(?:\.\d+)*[.)]\s|[a-zđ][.)]\s|[-•+]\s)/iu.test(text)
    if (open && !starts) out[out.length - 1] += ` ${text}`
    else out.push(text)
    open = full
  }
  return out.join('\n')
}
