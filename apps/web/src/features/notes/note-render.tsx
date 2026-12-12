import { isAllowedHref, type NoteDocType } from '@investhesis/domain'
import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

// The stored body is a strict `NoteDoc`; this maps it to React elements, never to markup text (no HTML is ever parsed).
type Node = { type: string; text?: string; content?: Node[]; marks?: Mark[]; attrs?: { level?: number; start?: number } }
type Mark = { type: string; attrs?: { href?: string } }

function NewTabHint() {
  const { t } = useTranslation('notes')
  return <span className="sr-only"> {t('sheet.newWindow')}</span>
}

function withMarks(text: string, marks: Mark[] = [], key: number): ReactNode {
  let out: ReactNode = text
  for (const mark of marks) {
    if (mark.type === 'bold') out = <strong>{out}</strong>
    else if (mark.type === 'italic') out = <em>{out}</em>
    else if (mark.type === 'strike') out = <s>{out}</s>
    else if (mark.type === 'code') out = <code className="rounded bg-muted px-1 font-mono text-[0.85em]">{out}</code>
    else if (mark.type === 'link') {
      const href = mark.attrs?.href
      // Re-checked on every render: a stored link that fails the rule is text, not a link.
      if (typeof href === 'string' && isAllowedHref(href)) {
        out = (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2">
            {out}
            <NewTabHint />
          </a>
        )
      }
    }
  }
  return <Fragment key={key}>{out}</Fragment>
}

const inline = (nodes: Node[] = []): ReactNode[] =>
  nodes.map((n, i) => (n.type === 'hardBreak' ? <br key={i} /> : withMarks(n.text ?? '', n.marks, i)))

const block = (n: Node, i: number): ReactNode => {
  switch (n.type) {
    case 'paragraph':
      // An empty paragraph keeps its height with a break, as the editor does.
      return <p key={i}>{n.content?.length ? inline(n.content) : <br />}</p>
    case 'heading':
      // The sheet's and the page's title is the h2, so a note's headings start at h3.
      return n.attrs?.level === 3 ? (
        <h4 key={i} className="text-sm font-semibold">
          {inline(n.content)}
        </h4>
      ) : (
        <h3 key={i} className="text-base font-semibold">
          {inline(n.content)}
        </h3>
      )
    case 'bulletList':
      return (
        <ul key={i} className="list-disc space-y-1 ps-6">
          {(n.content ?? []).map(item)}
        </ul>
      )
    case 'orderedList':
      return (
        <ol key={i} start={n.attrs?.start} className="list-decimal space-y-1 ps-6">
          {(n.content ?? []).map(item)}
        </ol>
      )
    case 'blockquote':
      return (
        <blockquote key={i} className="space-y-3 border-s-2 border-muted-foreground ps-3 text-muted-foreground">
          {(n.content ?? []).map(block)}
        </blockquote>
      )
    case 'codeBlock':
      return (
        <pre key={i} className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">
          <code>{(n.content ?? []).map((t) => t.text ?? '').join('')}</code>
        </pre>
      )
    case 'horizontalRule':
      return <hr key={i} className="border-border" />
    default:
      return null
  }
}

const item = (n: Node, i: number): ReactNode => <li key={i}>{(n.content ?? []).map(block)}</li>

/** The elements of a note body. Text is always a React text child; the sheet puts it inside `NoteView`. */
export const renderNote = (doc: NoteDocType): ReactNode[] => ((doc as unknown as Node).content ?? []).map(block)

const isBlank = (doc: NoteDocType): boolean => (doc.content as unknown as Node[]).every((n) => n.type === 'paragraph' && !n.content?.length)

/** The read view of a note body: `No text in this note.` for an empty one. */
export function NoteView({ doc }: { doc: NoteDocType }) {
  const { t } = useTranslation('notes')
  if (isBlank(doc)) return <p className="text-sm text-muted-foreground italic">{t('sheet.emptyBody')}</p>
  return <div className="space-y-3 text-sm leading-relaxed break-words text-foreground [&_li>p]:m-0">{renderNote(doc)}</div>
}
