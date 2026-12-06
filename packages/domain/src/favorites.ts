import { z } from 'zod'

/** Favorite Stocks v1.0: the body of `PUT /stocks/{id}/favorite`. Unknown keys fail with the key as the path. */
export const FavoriteInput = z.strictObject({ favorite: z.boolean() })
export type FavoriteInput = z.output<typeof FavoriteInput>
