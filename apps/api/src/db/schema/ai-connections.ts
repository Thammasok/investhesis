import { boolean, customType, pgSchema, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import type { AiCheckStatus, AiProvider } from '@investhesis/domain'

const app = pgSchema('app')

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' })

export const aiConnections = app.table('ai_connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  provider: text('provider').$type<AiProvider>().notNull(),
  model: text('model').notNull(),
  keyCiphertext: bytea('key_ciphertext').notNull(),
  keyNonce: bytea('key_nonce').notNull(),
  keyVersion: smallint('key_version').notNull().default(1),
  keyHint: text('key_hint').notNull(),
  isActive: boolean('is_active').notNull().default(false),
  checkStatus: text('check_status').$type<AiCheckStatus>(),
  checkedAt: timestamp('checked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
