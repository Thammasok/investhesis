import type { DbHandle } from '../src/db/client.ts'
import { uuidv7 } from '../src/lib/ids.ts'

type Any = Record<string, unknown>
export const txt = (text: string, marks?: Any[]) => (marks ? { type: 'text', text, marks } : { type: 'text', text })
export const para = (...content: Any[]) => ({ type: 'paragraph', content })
export const docOf = (...content: Any[]) => ({ type: 'doc', content })
/** A document with one paragraph of plain text. */
export const doc = (text: string) => docOf(para(txt(text)))
export const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] }

/** NT-G: every node and mark the editor can write. */
export const allNodesDoc = docOf(
  { type: 'heading', attrs: { level: 2 }, content: [txt('H2')] },
  { type: 'heading', attrs: { level: 3 }, content: [txt('H3')] },
  para(
    txt('b', [{ type: 'bold' }]),
    txt('i', [{ type: 'italic' }]),
    txt('s', [{ type: 'strike' }]),
    txt('c', [{ type: 'code' }]),
    txt('l', [{ type: 'link', attrs: { href: 'https://ir.adobe.com', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }]),
    { type: 'hardBreak' },
    txt('after'),
  ),
  { type: 'bulletList', content: [{ type: 'listItem', content: [para(txt('a')), { type: 'bulletList', content: [{ type: 'listItem', content: [para(txt('nested'))] }] }] }] },
  { type: 'orderedList', attrs: { start: 3, type: null }, content: [{ type: 'listItem', content: [para(txt('n'))] }] },
  { type: 'blockquote', content: [para(txt('q'))] },
  { type: 'codeBlock', attrs: { language: null }, content: [txt('x = 1\ny = 2')] },
  { type: 'horizontalRule' },
)

export const nestedQuotes = (depth: number) => {
  let n: Any = para(txt('deep'))
  for (let i = 0; i < depth; i++) n = { type: 'blockquote', content: [n] }
  return docOf(n)
}

/** Inserts one note straight into the table. */
export async function seedNote(
  handle: DbHandle,
  userId: string,
  stockId: string,
  over: { title?: string; text?: string; pinned?: boolean; createdAt?: string; updatedAt?: string; id?: string } = {},
): Promise<string> {
  const id = over.id ?? uuidv7()
  const text = over.text ?? 'seeded body'
  await handle.pool.query(
    `insert into app.notes (id, user_id, stock_id, title, body, body_text, pinned, created_at, updated_at)
     values ($1,$2,$3,$4,$5::jsonb,$6,$7, coalesce($8::timestamptz, now()), coalesce($9::timestamptz, $8::timestamptz, now()))`,
    [id, userId, stockId, over.title ?? 'Seeded', JSON.stringify(doc(text)), text, over.pinned ?? false, over.createdAt ?? null, over.updatedAt ?? null],
  )
  return id
}

/** Inserts `count` notes on one stock in one statement; titles are `<prefix> <n>`. */
export async function seedManyNotes(handle: DbHandle, userId: string, stockId: string, count: number, prefix = 'n', text = ''): Promise<void> {
  await handle.pool.query(
    `insert into app.notes (user_id, stock_id, title, body, body_text, updated_at)
     select $1, $2, $3 || ' ' || g, $4::jsonb, $5, now() - g * interval '1 second' from generate_series(1, $6::int) g`,
    [userId, stockId, prefix, JSON.stringify(text ? doc(text) : EMPTY_DOC), text, count],
  )
}

/** A valid document whose `JSON.stringify` is exactly `bytes` long (many bold runs, then ASCII padding). */
export function sizedDoc(bytes: number) {
  const bold = (s: string) => txt(s, [{ type: 'bold' }])
  const size = (d: unknown) => new TextEncoder().encode(JSON.stringify(d)).length
  const runs = Array.from({ length: Math.floor(bytes / 60) }, () => bold('a'))
  const base = size(docOf(para(...runs, bold('a'))))
  return docOf(para(...runs, bold('a'.repeat(1 + bytes - base))))
}
