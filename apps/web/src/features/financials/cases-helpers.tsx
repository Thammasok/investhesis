import { screen, waitFor, within } from '@testing-library/react'
import { expect } from 'vitest'
import userEvent from '@testing-library/user-event'
import { adbeFinancials, emptyFinancials } from '@/test/financials-fixtures'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import type { FinancialsRead } from './types'

// Shared by the financials TC-C case files (financials T-010): the ADBE stock, a stub that serves its read, and the panel helpers.
export const stock = makeStock({ ticker: 'ADBE', name: 'Adobe Inc.' })
export const FIN = `GET /stocks/${stock.id}/financials`
export const PERIODS = `/stocks/${stock.id}/financials/periods`

/** A stub that serves the stock and `financials` (the ADBE files by default). */
export const apiOf = (financials: FinancialsRead = adbeFinancials(), routes: Record<string, unknown> = {}) =>
  new StubApi({
    [`GET /stocks/${stock.id}`]: stock,
    [`GET /stocks/${stock.id}/theses`]: { items: [] },
    [FIN]: financials,
    'GET /lists': { items: [] },
    'GET /stocks': { items: [stock] },
    ...routes,
  })
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** Picks a `YYYY-MM-DD` day in the period dialog's Date Picker: opens it, chooses the year and month in the caption selects, presses the day. */
export async function pickPeriodDate(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, text: string) {
  const [year, month, day] = text.split('-').map(Number) as [number, number, number]
  await user.click(within(dialog).getByRole('button', { name: /^Period end date/ }))
  await user.selectOptions(await screen.findByLabelText('Choose the Year'), String(year))
  await user.selectOptions(screen.getByLabelText('Choose the Month'), String(month - 1))
  await user.click(screen.getByRole('button', { name: new RegExp(`${MONTH_NAMES[month - 1]} ${day}(st|nd|rd|th), ${year}$`) }))
}
/** Add period step 1 -> 2: presses Next and waits for the line items. */
export async function toValues(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('button', { name: 'Next' }))
  await waitFor(() => expect(within(dialog).getByRole('searchbox', { name: 'Find a line item' })).toBeVisible())
}
export const bare = () => apiOf(emptyFinancials())

export const tab = (name: string) => screen.getByRole('tab', { name })
export const panel = () => document.getElementById(tab('Financials').getAttribute('aria-controls') as string) as HTMLElement
export const headers = () => within(panel()).getAllByRole('columnheader').map((h) => h.textContent)
export const rowOf = (label: string) => within(panel()).getByRole('button', { name: label }).closest('tr') as HTMLElement
export const menuOf = (name: string) => within(panel()).getByRole('button', { name: `Actions for ${name}` })

/** Opens the stock page at `query` and waits for the table (or for the card heading when there is none). */
export async function open(query = '?tab=financials', stub = apiOf(), waitForTable = true) {
  const view = renderApp(`/stocks/${stock.id}${query}`, stub)
  await screen.findByRole('heading', { level: 1, name: /ADBE/ })
  if (waitForTable) await within(panel()).findByRole('region')
  else await within(panel()).findByRole('heading', { level: 2, name: 'Financials' })
  return { stub, ...view }
}

export const withoutStatement = (data: FinancialsRead, statement: 'income' | 'balance' | 'cashflow', frequency?: 'annual' | 'quarterly'): FinancialsRead => {
  const copy = structuredClone(data)
  const empty = { periods: [], values: {}, provider: {} }
  if (frequency) copy.statements[statement][frequency] = empty
  else copy.statements[statement] = { items: [], annual: empty, quarterly: { ...empty } }
  return copy
}



/** A stub that keeps the figures in memory: DELETE drops the period (answering its snapshot), restore brings the original back. */
export function serverApi(overrides: Record<string, unknown> = {}, original: FinancialsRead = adbeFinancials()) {
  let read: FinancialsRead = structuredClone(original)
  const dropped = (id: string) => {
    for (const statement of Object.values(read.statements)) {
      for (const block of [statement.annual, statement.quarterly]) {
        const index = block.periods.findIndex((p) => p.id === id)
        if (index < 0) continue
        const period = block.periods[index]!
        const count = Object.values(block.values).filter((c) => c[index] !== null && c[index] !== undefined).length
        block.periods.splice(index, 1)
        for (const column of Object.values(block.values)) column.splice(index, 1)
        return { period, count }
      }
    }
    throw new Error(`no period ${id}`)
  }
  return apiOf(original, {
    [FIN]: () => structuredClone(read),
    [`DELETE ${PERIODS}/:pid`]: (request: { params?: Record<string, string> }) => {
      const { period } = dropped(request.params?.['pid'] ?? '')
      return { snapshot: { ...period, stockId: stock.id, statement: 'income', frequency: 'annual', values: {} } }
    },
    [`POST ${PERIODS}/restore`]: (request: { body: unknown }) => {
      read = structuredClone(original)
      return (request.body as { entry: unknown }).entry
    },
    [`POST ${PERIODS}`]: (request: { body: Record<string, unknown> }) => ({ id: 'new-1', stockId: stock.id, ...request.body }),
    [`PATCH ${PERIODS}/:pid`]: (request: { params?: Record<string, string> }) => ({ id: request.params?.['pid'] }),
    ...overrides,
  })
}
