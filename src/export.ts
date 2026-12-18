import type { Change } from './engine/compare'
import type { Texts } from './i18n'

export function clauseName(change: Change, t: Texts): string {
  const clause = change.after ?? change.before!
  return clause.label ? `${clause.label}${clause.title ? `. ${clause.title}` : ''}` : t.opening
}

/** Every reason why a change needs a look, as short sentences. */
export function reasons(change: Change, t: Texts): string[] {
  if (!change.before) return [t.added]
  if (!change.after) return [t.removed]
  return [
    ...change.facts.map((f) => (f.before && f.after ? `${t.kind[f.kind]}: ${f.before} ${t.to} ${f.after}` : `${t.kind[f.kind]}: ${f.after ? t.factAdded : t.factRemoved} “${f.after ?? f.before}”`)),
    ...change.staleReferences.map((r) => t.stale(r.text, r.meant)),
    ...(change.moved ? [t.moved] : []),
    ...(change.level === 'wording' ? [t.wordingOnly] : []),
  ]
}

export function csv(changes: Change[], t: Texts): string {
  // A cell that starts with = + - @ would run as a formula when opened in a spreadsheet.
  const cell = (value: string) => `"${(/^[=+\-@\t]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`
  const rows = [[t.old, t.new, t.summary, ''], ...changes.filter((c) => c.level !== 'same').map((c) => [c.before?.label ?? '', c.after?.label ?? '', clauseName(c, t), [t[c.level], ...reasons(c, t)].join('; ')])]
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}
