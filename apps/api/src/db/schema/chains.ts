import { integer, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core'

const app = pgSchema('app')

export type ChainPositionColumn = 'Upstream' | 'Midstream' | 'Downstream' | 'Integrated'

export const chains = app.table('chains', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  nameKey: text('name_key').notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

// Primary key is (chain_id, stock_id); the typings do not need to declare it.
export const chainStocks = app.table('chain_stocks', {
  chainId: uuid('chain_id').notNull(),
  stockId: uuid('stock_id').notNull(),
  userId: uuid('user_id').notNull(),
  position: text('position').$type<ChainPositionColumn>(),
  addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
