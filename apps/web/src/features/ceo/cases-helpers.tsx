import { screen } from '@testing-library/react'
import { ApiError } from '@/lib/api-client'
import { makeCeoYear, makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import type { CeoYear } from './types'

/** Fixtures of the CEO cases: one stock and a fake of the CEO routes that answers like the API. */
export const stock = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation', gicsSector: 'Information Technology', listIds: [] })

/** CE-B: three rows, 2021 founder-led, 2023 and 2024 turnaround. */
export const ceoB = (): CeoYear[] => [
  makeCeoYear({ id: 'c-2024', stockId: stock.id, year: 2024, ceoName: 'Jane Doe', style: 'turnaround', note: 'Cut costs, exited two segments.' }),
  makeCeoYear({ id: 'c-2023', stockId: stock.id, year: 2023, ceoName: 'Jane Doe', style: 'turnaround' }),
  makeCeoYear({ id: 'c-2021', stockId: stock.id, year: 2021, ceoName: 'John Smith', style: 'founder_led' }),
]

export const listRoute = `GET /stocks/${stock.id}/ceo-years`
export const rowPath = (id: string) => `/stocks/${stock.id}/ceo-years/${id}`

const byYear = (rows: CeoYear[]) => [...rows].sort((a, b) => b.year - a.year)

/** A fake of `/stocks/:id/ceo-years` over an array: list, create, patch, delete (answers the snapshot) and restore. */
export function ceoServer(initial: CeoYear[] = ceoB()) {
  let rows = [...initial]
  let tick = 0
  const taken = (year: number, except?: string) => rows.find((r) => r.year === year && r.id !== except)
  const exists = (other: CeoYear) => new ApiError(409, { code: 'ceo_year_exists', existingId: other.id })
  const routes: Record<string, unknown> = {
    'GET /lists': { items: [makeList('core', 'Core')] },
    'GET /stocks': { items: [stock] },
    [`GET /stocks/${stock.id}`]: stock,
    [`GET /stocks/${stock.id}/theses`]: { items: [] },
    [listRoute]: () => ({ items: byYear(rows) }),
    [`POST /stocks/${stock.id}/ceo-years`]: (request: { body: unknown }) => {
      const body = request.body as { year: number; ceoName: string; style: CeoYear['style']; note?: string }
      const clash = taken(body.year)
      if (clash) throw exists(clash)
      const stamp = `2026-12-10T10:00:0${++tick}.000Z`
      const row = makeCeoYear({ id: `c-${body.year}`, stockId: stock.id, note: null, ...body, createdAt: stamp, updatedAt: stamp })
      rows.push(row)
      return row
    },
    [`PATCH ${rowPath(':ceoYearId')}`]: (request: { body: unknown; params?: Record<string, string> }) => {
      const id = request.params?.['ceoYearId'] ?? ''
      const row = rows.find((r) => r.id === id)
      if (!row) throw new ApiError(404, { code: 'not_found' })
      const patch = request.body as Partial<CeoYear>
      if (patch.year !== undefined && taken(patch.year, id)) throw exists(taken(patch.year, id)!)
      const next = { ...row, ...patch, updatedAt: `2026-12-11T10:00:0${++tick}.000Z` }
      rows = rows.map((r) => (r.id === id ? next : r))
      return next
    },
    [`DELETE ${rowPath(':ceoYearId')}`]: (request: { params?: Record<string, string> }) => {
      const id = request.params?.['ceoYearId'] ?? ''
      const row = rows.find((r) => r.id === id)
      if (!row) throw new ApiError(404, { code: 'not_found' })
      rows = rows.filter((r) => r.id !== id)
      return { snapshot: row }
    },
    [`POST /stocks/${stock.id}/ceo-years/restore`]: (request: { body: unknown }) => {
      const { entry } = request.body as { entry: CeoYear }
      const clash = taken(entry.year)
      if (clash) throw exists(clash)
      rows.push(entry)
      return entry
    },
  }
  return { api: new StubApi(routes), routes, rows: () => byYear(rows) }
}

/** The CEO history card, found by its heading. */
export const section = () => screen.getByRole('heading', { level: 2, name: /^(CEO history|ประวัติซีอีโอ)$/ }).closest('[data-slot="card"]') as HTMLElement
