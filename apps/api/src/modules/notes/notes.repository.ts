import { and, count, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm'
import { NOTE_LIMITS, noteExcerpt, type NoteDocType } from '@investhesis/domain'
import type { DbOrTx } from '../../db/client.ts'
import { notes, stocks } from '../../db/schema/index.ts'

export const NOTE_PK = 'notes_pkey'
export const NOTE_ID_USER = 'notes_id_user_id_key'

export type StockRef = { ticker: string; name: string; market: 'US' | 'TH' }

export type SummaryRow = {
  id: string
  stockId: string
  stock: StockRef
  title: string
  /** The start of the text, from which the service folds the excerpt: 200 characters, or 600 for a note that opens with a long run of white space (see `listNotes`). */
  head: string
  pinned: boolean
  createdAt: Date
  updatedAt: Date
}
export type NoteRow = SummaryRow & { body: NoteDocType; bodyText: string }

export type NewNote = {
  id: string
  stockId: string
  title: string
  body: NoteDocType
  bodyText: string
  pinned: boolean
  createdAt: Date
  updatedAt: Date
}

export type NoteChanges = { title?: string; body?: NoteDocType; bodyText?: string; updatedAt: Date }

/** A list sends this many characters per note: enough for a 160-character excerpt unless white space folds away. */
const HEAD_SHORT = 200
/** The head of a note whose short head folded to less than an excerpt. */
const HEAD_LONG = 600
const SURROGATE = /[\ud800-\udbff]/
/** True when an excerpt holds fewer than a full excerpt of code points (so more text could still fill it). */
const lacksExcerpt = (excerpt: string) =>
  excerpt.length < NOTE_LIMITS.excerpt || (SURROGATE.test(excerpt) && [...excerpt].length < NOTE_LIMITS.excerpt)

const summaryColumns = {
  id: notes.id,
  stockId: notes.stockId,
  title: notes.title,
  head: sql<string>`left(${notes.bodyText}, ${HEAD_SHORT})`,
  pinned: notes.pinned,
  createdAt: notes.createdAt,
  updatedAt: notes.updatedAt,
  ticker: stocks.ticker,
  stockName: stocks.name,
  market: stocks.market,
}

type Joined = {
  id: string
  stockId: string
  title: string
  head: string
  pinned: boolean
  createdAt: Date
  updatedAt: Date
  ticker: string
  stockName: string
  market: string
}

const toSummary = ({ ticker, stockName, market, ...rest }: Joined): SummaryRow => ({
  ...rest,
  stock: { ticker, name: stockName, market: market as 'US' | 'TH' },
})

const order = [desc(notes.pinned), desc(notes.updatedAt), desc(notes.id)] as const
const joinStocks = and(eq(stocks.id, notes.stockId), eq(stocks.userId, notes.userId))

export async function stockExists(db: DbOrTx, userId: string, stockId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: stocks.id })
    .from(stocks)
    .where(and(eq(stocks.id, stockId), eq(stocks.userId, userId)))
  return row !== undefined
}

export async function countNotes(db: DbOrTx, userId: string, stockId?: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(notes)
    .where(and(eq(notes.userId, userId), stockId ? eq(notes.stockId, stockId) : undefined))
  return row?.n ?? 0
}

/** `%`, `_` and `\` in the search text are literal. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

export async function listNotes(db: DbOrTx, userId: string, opts: { q?: string | undefined; stockId?: string | undefined }): Promise<SummaryRow[]> {
  const where: (SQL | undefined)[] = [eq(notes.userId, userId)]
  if (opts.stockId) where.push(eq(notes.stockId, opts.stockId))
  if (opts.q) {
    const like = `%${escapeLike(opts.q)}%`
    where.push(or(ilike(notes.title, like), ilike(notes.bodyText, like), ilike(stocks.ticker, like), ilike(stocks.name, like)))
  }
  const rows = await db
    .select(summaryColumns)
    .from(notes)
    .innerJoin(stocks, joinStocks)
    .where(and(...where))
    .orderBy(...order)
  const out = rows.map(toSummary)
  // The short head is cut off and its white space folds to less than an excerpt: read the long head for those notes only.
  const short = out.filter((r) => r.head.length >= HEAD_SHORT && lacksExcerpt(noteExcerpt(r.head)))
  if (short.length > 0) {
    const longer = await db
      .select({ id: notes.id, head: sql<string>`left(${notes.bodyText}, ${HEAD_LONG})` })
      .from(notes)
      .where(and(eq(notes.userId, userId), inArray(notes.id, short.map((r) => r.id))))
    const byId = new Map(longer.map((r) => [r.id, r.head]))
    for (const r of short) r.head = byId.get(r.id) ?? r.head
  }
  return out
}

/** Every note of the user for the backup: by stock id, then last edit (pinned does not matter), then id. */
export function listNotesForUser(db: DbOrTx, userId: string) {
  return db
    .select({
      id: notes.id,
      stockId: notes.stockId,
      title: notes.title,
      body: notes.body,
      text: notes.bodyText,
      pinned: notes.pinned,
      createdAt: notes.createdAt,
      updatedAt: notes.updatedAt,
    })
    .from(notes)
    .where(eq(notes.userId, userId))
    .orderBy(notes.stockId, desc(notes.updatedAt), desc(notes.id))
}

export async function findNote(db: DbOrTx, userId: string, id: string): Promise<NoteRow | undefined> {
  const [row] = await db
    .select({ ...summaryColumns, body: notes.body, bodyText: notes.bodyText })
    .from(notes)
    .innerJoin(stocks, joinStocks)
    .where(and(eq(notes.userId, userId), eq(notes.id, id)))
  if (!row) return undefined
  const { body, bodyText, ...joined } = row
  return { ...toSummary(joined), body, bodyText }
}

export async function insertNote(db: DbOrTx, userId: string, row: NewNote): Promise<NoteRow> {
  await db.insert(notes).values({ ...row, userId })
  const saved = await findNote(db, userId, row.id)
  if (!saved) throw new Error('note insert returned no row')
  return saved
}

export async function updateNote(db: DbOrTx, userId: string, id: string, changes: NoteChanges): Promise<NoteRow | undefined> {
  const updated = await db
    .update(notes)
    .set(changes)
    .where(and(eq(notes.userId, userId), eq(notes.id, id)))
    .returning({ id: notes.id })
  return updated.length === 0 ? undefined : findNote(db, userId, id)
}

export async function setPinned(db: DbOrTx, userId: string, id: string, pinned: boolean): Promise<boolean> {
  const rows = await db
    .update(notes)
    .set({ pinned })
    .where(and(eq(notes.userId, userId), eq(notes.id, id)))
    .returning({ id: notes.id })
  return rows.length > 0
}

export async function deleteNote(db: DbOrTx, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(notes)
    .where(and(eq(notes.userId, userId), eq(notes.id, id)))
    .returning({ id: notes.id })
  return rows.length > 0
}
