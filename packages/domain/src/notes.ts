import { z } from 'zod'
import { MESSAGES } from './messages.ts'
import { charLength } from './vocabulary.ts'

export const NOTE_NODES = [
  'doc',
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'codeBlock',
  'horizontalRule',
  'hardBreak',
  'text',
] as const
export const NOTE_MARKS = ['bold', 'italic', 'strike', 'code', 'link'] as const
export const LINK_PROTOCOLS = ['http', 'https', 'mailto'] as const

export const NOTE_LIMITS = {
  title: 120,
  text: 50_000,
  stored: 204_800,
  perStock: 500,
  perInvestor: 5_000,
  depth: 20,
  excerpt: 160,
} as const

/** True for an absolute http, https or mailto address (scheme case-insensitive, no leading space). */
export function isAllowedHref(href: string): boolean {
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(href)?.[1]
  return scheme !== undefined && (LINK_PROTOCOLS as readonly string[]).includes(scheme.toLowerCase())
}

export type NoteMark =
  | { type: 'bold' | 'italic' | 'strike' | 'code' }
  | { type: 'link'; attrs: { href: string; target?: string | null; rel?: string | null; class?: null; title?: null } }
export interface TextNode {
  type: 'text'
  text: string
  marks?: NoteMark[]
}
export type InlineNode = TextNode | { type: 'hardBreak' }
export interface ListItem {
  type: 'listItem'
  content: BlockNode[]
}
export type BlockNode =
  | { type: 'paragraph'; content?: InlineNode[] }
  | { type: 'heading'; attrs: { level: 2 | 3 }; content?: InlineNode[] }
  | { type: 'bulletList' | 'orderedList'; attrs?: { start?: number; type?: null }; content: ListItem[] }
  | { type: 'blockquote'; content: BlockNode[] }
  | { type: 'codeBlock'; attrs?: { language: null }; content?: TextNode[] }
  | { type: 'horizontalRule' }
export interface NoteDocType {
  type: 'doc'
  content: BlockNode[]
}

export const emptyNoteDoc: NoteDocType = { type: 'doc', content: [{ type: 'paragraph' }] }

type Path = (string | number)[]
type Add = (path: Path, message: string) => void
type Rec = Record<string, unknown>

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Reports keys outside `known`, each at its own path. */
function strictKeys(node: Rec, known: readonly string[], path: Path, add: Add) {
  for (const k of Object.keys(node)) if (!known.includes(k)) add([...path, k], MESSAGES.unknownField)
}

/** Checks an `attrs` object; `spec` maps each allowed key to its value test. */
function checkAttrs(node: Rec, spec: Record<string, (v: unknown) => boolean>, required: boolean, path: Path, add: Add) {
  const a = node.attrs
  if (a === undefined) {
    if (required) add([...path, 'attrs'], MESSAGES.required)
    return
  }
  if (!isRec(a)) return add([...path, 'attrs'], MESSAGES.noteBadDoc)
  strictKeys(a, Object.keys(spec), [...path, 'attrs'], add)
  for (const [k, ok] of Object.entries(spec)) {
    if (k in a) {
      if (!ok(a[k])) add([...path, 'attrs', k], MESSAGES.noteBadAttrs)
    } else if (required) add([...path, 'attrs', k], MESSAGES.required)
  }
}

const isNull = (v: unknown) => v === null
const nullOrString = (v: unknown) => v === null || typeof v === 'string'

function checkMark(m: unknown, path: Path, add: Add) {
  if (!isRec(m)) return add(path, MESSAGES.noteBadDoc)
  const t = m.type
  if (t === 'bold' || t === 'italic' || t === 'strike' || t === 'code') return strictKeys(m, ['type'], path, add)
  if (t !== 'link') return add([...path, 'type'], MESSAGES.noteMarkType)
  strictKeys(m, ['type', 'attrs'], path, add)
  const a = m.attrs
  if (!isRec(a)) return add([...path, 'attrs'], MESSAGES.required)
  strictKeys(a, ['href', 'target', 'rel', 'class', 'title'], [...path, 'attrs'], add)
  if (typeof a.href !== 'string' || !isAllowedHref(a.href)) add([...path, 'attrs', 'href'], MESSAGES.noteLinkHref)
  if ('target' in a && !nullOrString(a.target)) add([...path, 'attrs', 'target'], MESSAGES.noteBadAttrs)
  if ('rel' in a && !nullOrString(a.rel)) add([...path, 'attrs', 'rel'], MESSAGES.noteBadAttrs)
  if ('class' in a && !isNull(a.class)) add([...path, 'attrs', 'class'], MESSAGES.noteBadAttrs)
  // Tiptap 3.35's Link writes `title: null` on every link; a title text is not part of a note.
  if ('title' in a && !isNull(a.title)) add([...path, 'attrs', 'title'], MESSAGES.noteBadAttrs)
}

function checkText(n: unknown, path: Path, add: Add, allowMarks: boolean) {
  if (!isRec(n) || n.type !== 'text') return add([...path, 'type'], MESSAGES.noteNodeType)
  strictKeys(n, ['type', 'text', 'marks'], path, add)
  if (typeof n.text !== 'string' || n.text === '') add([...path, 'text'], MESSAGES.required)
  if (n.marks === undefined) return
  if (!Array.isArray(n.marks) || !allowMarks) return add([...path, 'marks'], MESSAGES.noteBadDoc)
  n.marks.forEach((m, i) => checkMark(m, [...path, 'marks', i], add))
}

function checkEach(v: unknown, path: Path, add: Add, check: (n: unknown, i: number) => void, required: boolean) {
  if (v === undefined && !required) return
  if (!Array.isArray(v)) return add(path, MESSAGES.required)
  v.forEach((n, i) => check(n, i))
}

function checkInline(content: unknown, path: Path, add: Add) {
  checkEach(
    content,
    path,
    add,
    (n, i) => {
      const p = [...path, i]
      if (isRec(n) && n.type === 'hardBreak') return strictKeys(n, ['type'], p, add)
      checkText(n, p, add, true)
    },
    false,
  )
}

/** `containers` counts the blockquote, list and list item levels above this node. */
function checkBlock(n: unknown, path: Path, add: Add, containers: number): void {
  if (!isRec(n)) return add(path, MESSAGES.noteBadDoc)
  const known = ['type', 'attrs', 'content']
  switch (n.type) {
    case 'paragraph':
      strictKeys(n, ['type', 'content'], path, add)
      return checkInline(n.content, [...path, 'content'], add)
    case 'heading':
      strictKeys(n, known, path, add)
      checkAttrs(n, { level: (v) => v === 2 || v === 3 }, true, path, add)
      return checkInline(n.content, [...path, 'content'], add)
    case 'horizontalRule':
      return strictKeys(n, ['type'], path, add)
    case 'codeBlock':
      strictKeys(n, known, path, add)
      checkAttrs(n, { language: isNull }, false, path, add)
      return checkEach(
        n.content,
        [...path, 'content'],
        add,
        (t, i) => checkText(t, [...path, 'content', i], add, false),
        false,
      )
    case 'blockquote':
    case 'bulletList':
    case 'orderedList': {
      const isList = n.type !== 'blockquote'
      strictKeys(n, isList ? known : ['type', 'content'], path, add)
      if (isList) checkAttrs(n, { start: (v) => Number.isInteger(v), type: isNull }, false, path, add)
      if (containers + 1 > NOTE_LIMITS.depth) return add(path, MESSAGES.noteTooDeep)
      return checkEach(
        n.content,
        [...path, 'content'],
        add,
        (c, i) => {
          const p = [...path, 'content', i]
          if (!isList) return checkBlock(c, p, add, containers + 1)
          if (!isRec(c) || c.type !== 'listItem') return add([...p, 'type'], MESSAGES.noteNodeType)
          strictKeys(c, ['type', 'content'], p, add)
          if (containers + 2 > NOTE_LIMITS.depth) return add(p, MESSAGES.noteTooDeep)
          checkEach(c.content, [...p, 'content'], add, (b, j) => checkBlock(b, [...p, 'content', j], add, containers + 2), true)
        },
        true,
      )
    }
    default:
      return add([...path, 'type'], MESSAGES.noteNodeType)
  }
}

function checkDoc(doc: unknown, add: Add) {
  if (!isRec(doc) || doc.type !== 'doc') return add(isRec(doc) ? ['type'] : [], MESSAGES.noteBadDoc)
  strictKeys(doc, ['type', 'content'], [], add)
  if (!Array.isArray(doc.content) || doc.content.length === 0) return add(['content'], MESSAGES.required)
  doc.content.forEach((b, i) => checkBlock(b, ['content', i], add, 0))
}

const blockText = (n: Rec): string[] => {
  const kids = Array.isArray(n.content) ? (n.content as Rec[]) : []
  switch (n.type) {
    case 'horizontalRule':
      return ['']
    case 'bulletList':
    case 'orderedList':
    case 'blockquote':
    case 'listItem':
      return kids.flatMap(blockText)
    default:
      return [kids.map((k) => (k.type === 'hardBreak' ? '\n' : String(k.text ?? ''))).join('')]
  }
}

/** The plain text of a document: blocks joined by a newline, a hard break as a newline, a rule as an empty line. */
export function noteText(doc: NoteDocType): string {
  return (doc.content as unknown as Rec[]).flatMap(blockText).join('\n')
}

/** The first 160 code points of `text`, white space folded to single spaces. */
export function noteExcerpt(text: string): string {
  const folded = text.replace(/\s+/g, ' ').trim()
  if (folded.length <= NOTE_LIMITS.excerpt) return folded // at most one UTF-16 unit per code point
  // Count code points without building an array: a list folds thousands of these.
  let end = 0
  for (let n = 0; n < NOTE_LIMITS.excerpt && end < folded.length; n++) end += (folded.codePointAt(end) ?? 0) > 0xffff ? 2 : 1
  return folded.slice(0, end)
}

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length

/** The strict note document; the size limits are checked only once the shape is valid. */
export const NoteDoc = z.unknown().superRefine((value, ctx) => {
  let bad = false
  checkDoc(value, (path, message) => {
    bad = true
    ctx.addIssue({ code: 'custom', path, message })
  })
  if (bad) return
  const doc = value as NoteDocType
  if (charLength(noteText(doc)) > NOTE_LIMITS.text) {
    ctx.addIssue({ code: 'custom', message: MESSAGES.noteTooLong, params: { code: 'note_too_long' } })
  } else if (utf8Bytes(JSON.stringify(doc)) > NOTE_LIMITS.stored) {
    ctx.addIssue({ code: 'custom', message: MESSAGES.noteTooLarge, params: { code: 'note_too_large' } })
  }
}) as unknown as z.ZodType<NoteDocType>

const title = z
  .string({ error: () => MESSAGES.required })
  .transform((s) => s.trim())
  .check((ctx) => {
    const n = charLength(ctx.value)
    if (n < 1 || n > NOTE_LIMITS.title || /[\r\n]/.test(ctx.value)) {
      ctx.issues.push({ code: 'custom', message: MESSAGES.noteTitleLength, input: ctx.value })
    }
  })

const unknownKeys = (v: Rec, known: readonly string[], ctx: z.RefinementCtx) => {
  for (const k of Object.keys(v)) {
    if (!known.includes(k)) ctx.addIssue({ code: 'custom', path: [k], message: MESSAGES.unknownField })
  }
}

/** One new note. Unknown keys fail with the key as the path. */
export const NoteInput = z
  .looseObject({ title, body: NoteDoc })
  .superRefine((v, ctx) => unknownKeys(v, ['title', 'body'], ctx))
export type NoteInput = z.output<typeof NoteInput>

/** Title and/or body; `{}` changes nothing. */
export const NotePatch = z
  .looseObject({ title: title.optional(), body: NoteDoc.optional() })
  .superRefine((v, ctx) => unknownKeys(v, ['title', 'body'], ctx))
export type NotePatch = z.output<typeof NotePatch>

export const NotePin = z
  .looseObject({ pinned: z.boolean({ error: () => MESSAGES.required }) })
  .superRefine((v, ctx) => unknownKeys(v, ['pinned'], ctx))
export type NotePin = z.output<typeof NotePin>

export interface NoteSummary {
  id: string
  stockId: string
  stock: { ticker: string; name: string; market: 'US' | 'TH' }
  title: string
  excerpt: string
  pinned: boolean
  createdAt: string
  updatedAt: string
}
export interface Note extends NoteSummary {
  body: NoteDocType
}
