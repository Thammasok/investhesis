import type { SharePosition, Transaction } from '@investhesis/domain'

/** `GET /stocks/:id/transactions`: the log newest first as the API orders it, and the position the domain worked out from it. */
export type TransactionLog = {
  position: SharePosition
  /** Held with no amount recorded (only while the log is empty). */
  heldUnknown: boolean
  transactions: Transaction[]
}
