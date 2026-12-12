import { boolean, jsonb, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import type { NoteDocType } from '@investhesis/domain'

const app = pgSchema('app')

export const notes = app.table('notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  stockId: uuid('stock_id').notNull(),
  title: text('title').notNull(),
  body: jsonb('body').$type<NoteDocType>().notNull(),
  bodyText: text('body_text').notNull(),
  pinned: boolean('pinned').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
