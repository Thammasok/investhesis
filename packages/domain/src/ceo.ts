import { z } from 'zod'
import { oneOf } from './fields.ts'
import { MESSAGES } from './messages.ts'
import { rejectUnknownKeys } from './stock-schema.ts'
import { charLength } from './vocabulary.ts'

export const CEO_STYLES = [
  'founder_led',
  'professional_manager',
  'turnaround',
  'operator',
  'visionary',
  'financial_engineer',
  'other',
] as const
export type CeoStyle = (typeof CEO_STYLES)[number]

export const CEO_YEAR_MIN = 1900
export const CEO_NAME_MAX = 100
export const CEO_NOTE_MAX = 1_000

const LATEST_OFFSET_MS = 14 * 60 * 60 * 1000

/** The latest calendar year anywhere on Earth (UTC+14) at `now`. */
export function latestCeoYear(now: Date): number {
  return new Date(now.getTime() + LATEST_OFFSET_MS).getUTCFullYear()
}

const normaliseText = (s: string) => s.replaceAll('\r\n', '\n').trim()

const ceoName = z
  .string({ error: () => MESSAGES.required })
  .transform((s) => s.trim())
  .check((ctx) => {
    const n = charLength(ctx.value)
    if (n < 1 || n > CEO_NAME_MAX) ctx.issues.push({ code: 'custom', message: MESSAGES.ceoNameLength, input: ctx.value })
  })

const note = z
  .string({ error: () => MESSAGES.required })
  .transform(normaliseText)
  .check((ctx) => {
    if (charLength(ctx.value) > CEO_NOTE_MAX) {
      ctx.issues.push({ code: 'custom', message: MESSAGES.ceoNoteLength, input: ctx.value })
    }
  })
  .transform((s) => (s === '' ? null : s))
  .nullish()
  .transform((v) => (v === undefined ? undefined : (v ?? null)))

const year = (currentYear: number) =>
  z
    .number({ error: () => MESSAGES.ceoYearRange(currentYear) })
    .refine((n) => Number.isInteger(n) && n >= CEO_YEAR_MIN && n <= currentYear, {
      error: MESSAGES.ceoYearRange(currentYear),
    })

const KNOWN = ['year', 'ceoName', 'style', 'note']

export interface CeoYearSchemaArgs {
  /** The latest year a row may carry. The domain never reads the clock. */
  currentYear: number
}

/** One new CEO year. Unknown keys fail with the key as the path. */
export function ceoYearInput({ currentYear }: CeoYearSchemaArgs) {
  return z
    .looseObject({ year: year(currentYear), ceoName, style: oneOf(CEO_STYLES), note })
    .superRefine((v, ctx) => rejectUnknownKeys(v, KNOWN, ctx))
}
export type CeoYearInput = z.output<ReturnType<typeof ceoYearInput>>

/** Every field optional; `note: null` clears; `{}` changes nothing. */
export function ceoYearPatch({ currentYear }: CeoYearSchemaArgs) {
  return z
    .looseObject({
      year: year(currentYear).optional(),
      ceoName: ceoName.optional(),
      style: oneOf(CEO_STYLES).optional(),
      note,
    })
    .superRefine((v, ctx) => rejectUnknownKeys(v, KNOWN, ctx))
}
export type CeoYearPatch = z.output<ReturnType<typeof ceoYearPatch>>

/** A stored row as the API returns it and the backup holds it. */
export interface CeoYear {
  id: string
  stockId: string
  year: number
  ceoName: string
  style: CeoStyle
  note: string | null
  createdAt: string
  updatedAt: string
}
