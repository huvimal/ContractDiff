import { useMemo, useRef, useState, type DragEvent } from 'react'
import { compare, type Change, type Level, type ParagraphPair } from './engine/compare'
import { facts } from './engine/facts'
import type { Clause } from './engine/parse'
import { clauseName, csv, reasons } from './export'
import { texts, type Language, type Texts } from './i18n'
import { readFile, ReadError } from './read'
import sampleAfter from './samples/after.txt?raw'
import sampleBefore from './samples/before.txt?raw'

interface Source { name: string; text: string; sample?: boolean; warn?: boolean }
type Filter = 'check' | 'wording' | 'format' | 'all'

const firstLanguage = (): Language => {
  const asked = new URLSearchParams(location.search).get('lang')
  return asked === 'en' || asked === 'vi' ? asked : navigator.language.startsWith('vi') ? 'vi' : 'en'
}

export default function App() {
  const [language, setLanguage] = useState<Language>(firstLanguage)
  const t = texts[language]
  const [before, setBefore] = useState<Source | null>({ name: 'sample', text: sampleBefore, sample: true })
  const [after, setAfter] = useState<Source | null>({ name: 'sample', text: sampleAfter, sample: true })
  const [filter, setFilter] = useState<Filter>('check')
  const result = useMemo(() => (before && after ? compare(before.text, after.text) : null), [before, after])
  const count = (level: Level) => result?.changes.filter((c) => c.level === level).length ?? 0
  const visible = result?.changes.filter((c) => filter === 'all' || c.level === filter) ?? []
  const isSample = before?.sample && after?.sample

  // Choosing one file while the sample is shown starts a fresh comparison.
  const set = (side: 'before' | 'after') => (source: Source) => {
    if (side === 'before') { setBefore(source); if (after?.sample) setAfter(null) } else { setAfter(source); if (before?.sample) setBefore(null) }
    setFilter('check')
  }
  const showSample = () => { setBefore({ name: 'sample', text: sampleBefore, sample: true }); setAfter({ name: 'sample', text: sampleAfter, sample: true }); setFilter('check') }
  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv(result!.changes, t)], { type: 'text/csv;charset=utf-8' }))
    link.download = 'contract-changes.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  return (
    <div lang={language}>
      <header className="top">
        <div className="brand"><strong>ContractDiff</strong><span>{t.tagline}</span></div>
        <div className="top-links">
          {!isSample && <button className="link" onClick={showSample}>{t.sample}</button>}
          <a href="https://github.com/huvimal/ContractDiff">{t.source}</a>
          <button className="link" onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')} lang={language === 'vi' ? 'en' : 'vi'}>{language === 'vi' ? 'English' : 'Tiếng Việt'}</button>
        </div>
      </header>

      <section className="sources">
        <Slot side="old" t={t} source={before} onChange={set('before')} />
        <Slot side="new" t={t} source={after} onChange={set('after')} />
        <p className="private">{t.private}</p>
      </section>

      {!result && <p className="waiting">{t.needTwo}</p>}
      {result && (
        <main>
          <div className="verdict">
            <h1>{result.changes.every((c) => c.level === 'same') ? t.identical : t.headline(count('check'), result.changes.length)}</h1>
            <div className="actions"><button onClick={download}>{t.download}</button><button onClick={() => print()}>{t.print}</button></div>
          </div>
          <nav className="filters" aria-label={t.summary}>
            {(['check', 'wording', 'format', 'all'] as Filter[]).map((f) => (
              <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{t[f]} <b>{f === 'all' ? result.changes.length : count(f)}</b></button>
            ))}
          </nav>
          <div className="work">
            <aside aria-label={t.summary}>
              <ol>{visible.map((c) => (
                <li key={c.id}><a href={`#c-${c.id}`}><strong>{clauseName(c, t)}</strong>{reasons(c, t).slice(0, 4).map((r, i) => <span key={i}>{r}</span>)}</a></li>
              ))}</ol>
            </aside>
            <div className="paper">
              <div className="columns-head"><span>{t.old}</span><span /><span>{t.new}</span></div>
              {visible.length ? visible.map((c) => <ClauseRow key={c.id} change={c} t={t} />) : <p className="nothing">{t.empty}</p>}
            </div>
          </div>
          <p className="notice">{t.notLegal}</p>
        </main>
      )}
    </div>
  )
}

function Slot({ side, t, source, onChange }: { side: 'old' | 'new'; t: Texts; source: Source | null; onChange: (s: Source) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<{ busy?: boolean; error?: string; over?: boolean; paste?: string }>({})
  const open = async (file: File | undefined) => {
    if (!file) return
    setState({ busy: true })
    try {
      const text = await readFile(file)
      onChange({ name: file.name, text, warn: file.name.toLowerCase().endsWith('.docx') && !/^\s*(?:Điều|Article|Clause|Section)\s+\d|^\s*\d{1,2}[.)]\s/imu.test(text) })
      setState({})
    } catch (error) {
      setState({ error: t[error instanceof ReadError ? error.reason : 'badFile'] })
    }
  }
  const drop = (e: DragEvent) => { e.preventDefault(); void open(e.dataTransfer.files[0]) }
  return (
    <div className={`slot ${side}${state.over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); if (!state.over) setState({ ...state, over: true }) }} onDragLeave={() => setState({ ...state, over: false })} onDrop={drop}>
      <h2>{t[side]}</h2>
      {state.paste !== undefined ? (
        <form onSubmit={(e) => { e.preventDefault(); if (state.paste!.trim()) { onChange({ name: 'pasted', text: state.paste! }); setState({}) } }}>
          <textarea autoFocus aria-label={t.pasteHint} placeholder={t.pasteHint} value={state.paste} onChange={(e) => setState({ paste: e.target.value })} />
          <button type="submit" disabled={!state.paste.trim()}>{t.use}</button> <button type="button" className="link" onClick={() => setState({})}>{t.cancel}</button>
        </form>
      ) : (
        <>
          <p className="file">{state.busy ? t.reading : source ? (source.sample ? t.sampleName : source.name === 'pasted' ? t.pasted : source.name) : t.drop}</p>
          <input ref={input} type="file" accept=".docx,.pdf,.txt" hidden data-testid={`file-${side}`} onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
          <button onClick={() => input.current!.click()}>{source && !source.sample ? t.replace : t.choose}</button> <button className="link" onClick={() => setState({ paste: '' })}>{t.paste}</button>
          {source?.warn && <p className="problem">{t.autoNumber}</p>}
          {state.error && <p className="problem" role="alert">{state.error}</p>}
        </>
      )}
    </div>
  )
}

function ClauseRow({ change: c, t }: { change: Change; t: Texts }) {
  const notes = [...c.staleReferences.map((r) => t.stale(r.text, r.meant)), ...(c.moved ? [t.moved] : []), ...(c.renumbered && c.before!.number && c.after!.number ? [t.renumbered(c.before!.number, c.after!.number)] : [])]
  return (
    <article id={`c-${c.id}`} className={`clause ${c.level}`}>
      <div className="side old">{c.before ? <><h3>{heading(c, c.before, t)}</h3>{c.paragraphs.map((p, i) => <Paragraph key={i} pair={p} side="before" change={c} />)}</> : <p className="absent">{t.missing}</p>}</div>
      <div className="spine" aria-hidden="true"><span>{c.before ? c.before.number || '·' : '+'}</span><i className={c.moved ? 'bent' : ''} /><span>{c.after ? c.after.number || '·' : '−'}</span></div>
      <div className="side new">{c.after ? <><h3>{heading(c, c.after, t)}</h3>{c.paragraphs.map((p, i) => <Paragraph key={i} pair={p} side="after" change={c} />)}</> : <p className="absent">{t.gone}</p>}</div>
      {notes.length > 0 && <ul className="notes">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
    </article>
  )
}

/** An unchanged title belongs in the heading. A changed one is shown below it with its changes marked. */
const heading = (c: Change, clause: Clause, t: Texts) => (!clause.label ? t.opening : clause.title && c.before?.title === c.after?.title ? `${clause.label}. ${clause.title}` : clause.label)

function Paragraph({ pair, side, change }: { pair: ParagraphPair; side: 'before' | 'after'; change: Change }) {
  const text = pair[side]
  if (text === null || !text) return null
  const skip = side === 'before' ? 'added' : 'removed'
  return (
    <p>
      {pair[side === 'before' ? 'beforeNumber' : 'afterNumber']}
      {pair.pieces.filter((p) => p.type !== skip).map((p, i) => (p.type === 'same' ? <span key={i}>{p.text}</span> : side === 'before' ? <del key={i}><Marked text={p.text} side={side} change={change} /></del> : <ins key={i}><Marked text={p.text} side={side} change={change} /></ins>))}
    </p>
  )
}

/** Amounts, periods and dates that really changed get the highlighter. "45 triệu" for "45.000.000" does not. */
function Marked({ text, side, change }: { text: string; side: 'before' | 'after'; change: Change }) {
  const out = []
  let at = 0
  for (const f of facts(text)) if (['money', 'percent', 'duration', 'date', 'quantity'].includes(f.kind) && (!change.before || !change.after || change.facts.some((c) => c[side]?.includes(f.text)))) {
    out.push(text.slice(at, f.start), <mark key={f.start}>{f.text}</mark>)
    at = f.start + f.text.length
  }
  return <>{out}{text.slice(at)}</>
}
