import type { z } from 'zod'
import { MESSAGES } from './messages.ts'

/** Rejects any key outside the shape; the issue path is the key itself. */
export function rejectUnknownKeys(value: Record<string, unknown>, known: readonly string[], ctx: z.RefinementCtx) {
  for (const key of Object.keys(value)) {
    if (!known.includes(key)) ctx.addIssue({ code: 'custom', path: [key], message: MESSAGES.unknownField })
  }
}
