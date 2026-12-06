import { z } from 'zod'
import { rejectUnknownKeys } from './reject-unknown.ts'

const shape = { favorite: z.boolean() }

/**
 * Favorite Stocks v1.0: the body of `PUT /stocks/{id}/favorite`. Strict like the other inputs: an
 * unknown key fails with the key as the issue path (a plain `strictObject` reports an empty path).
 */
export const FavoriteInput = z.looseObject(shape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(shape), ctx)
})
export type FavoriteInput = z.output<typeof FavoriteInput>
