import { z } from 'zod'
import {
  NOTE_LIMITS,
  NoteInput,
  NotePatch,
  NotePin,
  noteExcerpt,
  noteText,
  type Note,
  type NoteDocType,
  type NoteSummary,
} from '@investhesis/domain'
import type { Db, DbOrTx } from '../../db/client.ts'
import { AppError, type FieldError } from '../../lib/app-error.ts'
import { uuidv7 } from '../../lib/ids.ts'
import { pgError } from '../lists/lists.repository.ts'
import { lockNotes } from './notes-lock.ts'
import * as repo from './notes.repository.ts'

type Clock = () => Date

const notFound = () => new AppError({ status: 404, code: 'not_found' })
const invalid = (errors: FieldError[]) => new AppError({ status: 400, code: 'validation_failed', errors })

const issues = (error: z.ZodError, prefix = ''): FieldError[] =>
  error.issues.map((i) => ({ path: prefix + i.path.join('.'), message: i.message }))

/** Postgres text and jsonb cannot hold NUL; refuse it here so it is a 400, not a 500. */
function nulErrors(value: { title?: string | undefined; body?: NoteDocType | undefined }, prefix = ''): FieldError[] {
  const out: FieldError[] = []
  if (value.title?.includes('\u0000')) out.push({ path: `${prefix}title`, message: 'must not contain a NUL character' })
  if (value.body !== undefined && JSON.stringify(value.body).includes('\\u0000')) {
    out.push({ path: `${prefix}body`, message: 'must not contain a NUL character' })
  }
  return out
}

const summaryOf = (row: repo.SummaryRow, excerpt: string): NoteSummary => ({
  id: row.id,
  stockId: row.stockId,
  stock: row.stock,
  title: row.title,
  excerpt,
  pinned: row.pinned,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const toSummary = (row: repo.SummaryRow) => summaryOf(row, noteExcerpt(row.head))
export const toNote = (row: repo.NoteRow): Note => ({ ...summaryOf(row, noteExcerpt(row.bodyText)), body: row.body })

async function requireStock(db: DbOrTx, userId: string, stockId: string): Promise<void> {
  if (!(await repo.stockExists(db, userId, stockId))) throw notFound()
}

export async function listAll(db: Db, userId: string, opts: { q?: string | undefined; stockId?: string | undefined }) {
  const [rows, total] = await Promise.all([repo.listNotes(db, userId, opts), repo.countNotes(db, userId)])
  return { items: rows.map(toSummary), total }
}

export async function listForStock(db: Db, userId: string, stockId: string) {
  await requireStock(db, userId, stockId)
  return { items: (await repo.listNotes(db, userId, { stockId })).map(toSummary) }
}

export async function get(db: Db, userId: string, id: string): Promise<Note> {
  const row = await repo.findNote(db, userId, id)
  if (!row) throw notFound()
  return toNote(row)
}

/** Both count limits, the stock's first. Caller holds the investor's note lock. */
async function checkLimits(tx: DbOrTx, userId: string, stockId: string): Promise<void> {
  if ((await repo.countNotes(tx, userId, stockId)) >= NOTE_LIMITS.perStock) {
    throw new AppError({ status: 409, code: 'note_limit', extensions: { scope: 'stock', limit: NOTE_LIMITS.perStock } })
  }
  if ((await repo.countNotes(tx, userId)) >= NOTE_LIMITS.perInvestor) {
    throw new AppError({ status: 409, code: 'note_limit', extensions: { scope: 'investor', limit: NOTE_LIMITS.perInvestor } })
  }
}

export async function create(db: Db, now: Clock, userId: string, stockId: string, body: unknown): Promise<Note> {
  const parsed = NoteInput.safeParse(body)
  if (!parsed.success) throw invalid(issues(parsed.error))
  const nul = nulErrors(parsed.data)
  if (nul.length > 0) throw invalid(nul)
  const at = now()
  return db.transaction(async (tx) => {
    await lockNotes(tx, userId)
    await requireStock(tx, userId, stockId)
    await checkLimits(tx, userId, stockId)
    try {
      const row = await repo.insertNote(tx, userId, {
        id: uuidv7(),
        stockId,
        title: parsed.data.title,
        body: parsed.data.body,
        bodyText: noteText(parsed.data.body),
        pinned: false,
        createdAt: at,
        updatedAt: at,
      })
      return toNote(row)
    } catch (e) {
      if (pgError(e)?.code === '23503') throw notFound()
      throw e
    }
  })
}

/** Key order is not part of a document's meaning. */
function canonical(v: unknown): string {
  const walk = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(walk)
      : x !== null && typeof x === 'object'
        ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, val]) => [k, walk(val)]))
        : x
  return JSON.stringify(walk(v))
}

export async function update(db: Db, now: Clock, userId: string, id: string, body: unknown): Promise<Note> {
  const patch = NotePatch.safeParse(body)
  if (!patch.success) throw invalid(issues(patch.error))
  const nul = nulErrors(patch.data)
  if (nul.length > 0) throw invalid(nul)
  const current = await repo.findNote(db, userId, id)
  if (!current) throw notFound()

  const { title, body: doc } = patch.data
  const changes: Omit<repo.NoteChanges, 'updatedAt'> = {
    ...(title !== undefined && title !== current.title && { title }),
    ...(doc !== undefined && canonical(doc) !== canonical(current.body) && { body: doc, bodyText: noteText(doc) }),
  }
  if (Object.keys(changes).length === 0) return toNote(current)

  // The Edited marker is updated_at > created_at, so a real edit always moves it forward.
  const t = now()
  const floor = Math.max(current.createdAt.getTime(), current.updatedAt.getTime())
  const updatedAt = t.getTime() > floor ? t : new Date(floor + 1)
  const row = await repo.updateNote(db, userId, id, { ...changes, updatedAt })
  if (!row) throw notFound()
  return toNote(row)
}

export async function pin(db: Db, userId: string, id: string, body: unknown): Promise<{ id: string; pinned: boolean }> {
  const parsed = NotePin.safeParse(body)
  if (!parsed.success) throw invalid(issues(parsed.error))
  if (!(await repo.setPinned(db, userId, id, parsed.data.pinned))) throw notFound()
  return { id, pinned: parsed.data.pinned }
}

export async function remove(db: Db, userId: string, id: string): Promise<{ snapshot: Note }> {
  return db.transaction(async (tx) => {
    const row = await repo.findNote(tx, userId, id)
    if (!row || !(await repo.deleteNote(tx, userId, id))) throw notFound()
    return { snapshot: toNote(row) }
  })
}

const RESTORE_KEYS = ['id', 'stockId', 'stock', 'title', 'excerpt', 'body', 'pinned', 'createdAt', 'updatedAt']
const Stamps = z.object({
  id: z.uuid(),
  stockId: z.uuid(),
  pinned: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})

/** Puts a whole deleted note back with its id, pin and times (Undo). */
export async function restore(db: Db, userId: string, body: unknown): Promise<Note> {
  const entry = (body as { entry?: unknown } | null)?.entry
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
    throw invalid([{ path: 'entry', message: 'is required' }])
  }
  const raw = entry as Record<string, unknown>
  const errors: FieldError[] = Object.keys(raw)
    .filter((k) => !RESTORE_KEYS.includes(k))
    .map((k) => ({ path: `entry.${k}`, message: 'is not an accepted field' }))

  const stamps = Stamps.safeParse(raw)
  if (!stamps.success) errors.push(...issues(stamps.error, 'entry.'))
  else if (Date.parse(stamps.data.createdAt) > Date.parse(stamps.data.updatedAt)) {
    errors.push({ path: 'entry.updatedAt', message: 'must not be before createdAt' })
  }
  const parsed = NoteInput.safeParse({ title: raw['title'], body: raw['body'] })
  if (!parsed.success) errors.push(...issues(parsed.error, 'entry.'))
  else errors.push(...nulErrors(parsed.data, 'entry.'))
  if (errors.length > 0 || !parsed.success || !stamps.success) throw invalid(errors)

  return db.transaction(async (tx) => {
    await lockNotes(tx, userId)
    await requireStock(tx, userId, stamps.data.stockId)
    await checkLimits(tx, userId, stamps.data.stockId)
    try {
      const row = await repo.insertNote(tx, userId, {
        id: stamps.data.id,
        stockId: stamps.data.stockId,
        title: parsed.data.title,
        body: parsed.data.body,
        bodyText: noteText(parsed.data.body),
        pinned: stamps.data.pinned,
        createdAt: new Date(stamps.data.createdAt),
        updatedAt: new Date(stamps.data.updatedAt),
      })
      return toNote(row)
    } catch (e) {
      const pg = pgError(e)
      if (pg?.code === '23505' && (pg.constraint === repo.NOTE_PK || pg.constraint === repo.NOTE_ID_USER)) {
        throw new AppError({ status: 409, code: 'note_exists', detail: 'A note with this id already exists.' })
      }
      if (pg?.code === '23503') throw notFound()
      throw e
    }
  })
}
