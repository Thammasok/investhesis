import { bigint, date, numeric, pgSchema, text, time, timestamp, uuid } from 'drizzle-orm/pg-core'

const app = pgSchema('app')

export const cashEntries = app.table('cash_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  portfolioId: uuid('portfolio_id').notNull(),
  seq: bigint('seq', { mode: 'number' }).notNull().generatedAlwaysAsIdentity(),
  kind: text('kind').$type<'deposit' | 'withdrawal' | 'conversion' | 'dividend' | 'opening'>().notNull(),
  entryDate: date('entry_date').notNull(),
  entryTime: time('entry_time', { precision: 0 }),
  currency: text('currency').$type<'USD' | 'THB'>().notNull(),
  amount: numeric('amount', { precision: 18, scale: 4 }).notNull(),
  rate: numeric('rate', { precision: 18, scale: 6 }),
  amountReceived: numeric('amount_received', { precision: 18, scale: 4 }),
  stockId: uuid('stock_id'),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
