import { pgSchema, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core'

const app = pgSchema('app')

export type CeoStyleColumn =
  | 'founder_led'
  | 'professional_manager'
  | 'turnaround'
  | 'operator'
  | 'visionary'
  | 'financial_engineer'
  | 'other'

export const ceoYears = app.table('ceo_years', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  stockId: uuid('stock_id').notNull(),
  year: smallint('year').notNull(),
  ceoName: text('ceo_name').notNull(),
  style: text('style').$type<CeoStyleColumn>().notNull(),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
