import { z } from 'zod'

export const ProblemOut = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  existingId: z.string().optional(),
  limit: z.number().int().optional(),
  requestId: z.string().optional(),
})
