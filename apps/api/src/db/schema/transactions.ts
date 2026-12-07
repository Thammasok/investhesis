import { bigint, boolean, date, numeric, pgSchema, text, time, timestamp, uuid } from 'drizzle-orm/pg-core'

const app = pgSchema('app')

// numeric, date and time are strings in JS: no float, no Date, no time-zone shift.
export const shareTransactions = app.table('share_transactions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  stockId: uuid('stock_id').notNull(),
  portfolioId: uuid('portfolio_id').notNull(),
  seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
  type: text('type').$type<'buy' | 'sell'>().notNull(),
  tradeDate: date('trade_date', { mode: 'string' }).notNull(),
  tradeTime: time('trade_time', { precision: 0 }),
  shares: numeric('shares', { precision: 18, scale: 4 }).notNull(),
  price: numeric('price', { precision: 18, scale: 4 }).notNull(),
  fee: numeric('fee', { precision: 18, scale: 4 }),
  currency: text('currency').$type<'USD' | 'THB'>().notNull(),
  note: text('note'),
  openingBalance: boolean('opening_balance').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
