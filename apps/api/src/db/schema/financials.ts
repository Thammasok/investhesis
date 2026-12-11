import { boolean, date, integer, numeric, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import type { FinancialCurrency, Frequency, LineItemKind, Statement, ValueSource } from '@investhesis/domain'

const app = pgSchema('app')

export const financialLineItems = app.table('financial_line_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  stockId: uuid('stock_id').notNull(),
  statement: text('statement').$type<Statement>().notNull(),
  key: text('key').notNull(),
  label: text('label').notNull(),
  parentKey: text('parent_key'),
  position: integer('position').notNull(),
  kind: text('kind').$type<LineItemKind>().notNull(),
})

export const financialPeriods = app.table('financial_periods', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  stockId: uuid('stock_id').notNull(),
  statement: text('statement').$type<Statement>().notNull(),
  frequency: text('frequency').$type<Frequency>().notNull(),
  isTtm: boolean('is_ttm').notNull().default(false),
  periodEnd: date('period_end', { mode: 'string' }),
  currency: text('currency').$type<FinancialCurrency>().notNull(),
  fiscalLabel: text('fiscal_label'),
  sourceNote: text('source_note'),
  retrievedAt: timestamp('retrieved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const financialValues = app.table('financial_values', {
  periodId: uuid('period_id').notNull(),
  lineItemId: uuid('line_item_id').notNull(),
  userId: uuid('user_id').notNull(),
  value: numeric('value', { precision: 28, scale: 4 }).notNull(),
  source: text('source').$type<ValueSource>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
