import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// CEO Style T-007, TC-C-2479: Group by CEO style, single-valued, with a Not set group and the usual Over N% badge.
const usd = (shares: string, cost: string) => ({ shares, averageCost: cost, costCurrency: 'USD' as const })
const data = () => [
  ...['A', 'B', 'C', 'D'].map((t) => makeStock({ ticker: `T${t}`, ceoStyle: 'turnaround', holding: usd('10.0000', '10.0000') })),
  makeStock({ ticker: 'O1', ceoStyle: 'operator', holding: usd('10.0000', '10.0000') }),
  makeStock({ ticker: 'O2', ceoStyle: 'operator' }),
  makeStock({ ticker: 'F1', ceoStyle: 'founder_led' }),
  makeStock({ ticker: 'N1', ceoStyle: null }),
  makeStock({ ticker: 'N2', ceoStyle: null }),
]
const apiFor = () =>
  new StubApi({
    'GET /stocks': { items: data() },
    'GET /lists': { items: [makeList('core', 'Core', 0)] },
    'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: '36.000000', usdThbRateUpdatedAt: '2026-11-23T10:00:00.000Z' },
    'GET /portfolios': { items: [] },
  })
const open = async (search: string) => {
  const stub = apiFor()
  const view = renderApp(`/concentration${search}`, stub)
  await screen.findByRole('heading', { level: 1, name: 'Concentration' }, { timeout: 8000 })
  return { ...view, stub }
}
const rowFor = (label: string) => screen.getByRole('button', { name: `Show stocks in ${label}` }).closest('tr') as HTMLElement
const groups = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getByRole('button').textContent)

describe('Group by CEO style', () => {
  it('TC-C-2479 count view: groups by label in size order, Not set last, each stock once, Over 40% on the big group', async () => {
    await open('?lens=ceoStyle')
    expect(screen.getByRole('combobox', { name: 'Group by' })).toHaveTextContent('CEO style')
    expect(groups()).toEqual(['Turnaround', 'Operator', 'Founder-led', 'Not set'])
    expect(within(rowFor('Turnaround')).getByText('44.4%')).toBeInTheDocument()
    expect(within(rowFor('Turnaround')).getByText('Over 40%')).toBeInTheDocument()
    expect(within(rowFor('Operator')).queryByText(/Over/)).not.toBeInTheDocument()
    // single-valued: the counts add up to the nine stocks and there is no multi-value note
    const counts = screen.getAllByRole('row').slice(1).map((r) => Number(within(r).getAllByRole('cell')[1]?.textContent))
    expect(counts.reduce((a, b) => a + b, 0)).toBe(9)
    expect(screen.queryByText(/counted in each/i)).not.toBeInTheDocument()
  })

  it('TC-C-2479 value view groups the held value and a regroup sends no request', async () => {
    const { stub } = await open('?lens=ceoStyle&measure=value')
    expect(within(rowFor('Turnaround')).getByText('฿14,400.00')).toBeInTheDocument()
    expect(within(rowFor('Turnaround')).getByText('80.0%')).toBeInTheDocument()
    expect(within(rowFor('Not set')).getByText('฿0.00')).toBeInTheDocument()
    const reads = stub.calls.length
    await userEvent.click(screen.getByRole('radio', { name: 'Count' }))
    await waitFor(() => expect(groups()).toContain('Founder-led'))
    await userEvent.click(screen.getByRole('combobox', { name: 'Group by' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Market' }))
    await userEvent.click(screen.getByRole('combobox', { name: 'Group by' }))
    await userEvent.click(await screen.findByRole('option', { name: 'CEO style' }))
    await waitFor(() => expect(groups()).toEqual(['Turnaround', 'Operator', 'Founder-led', 'Not set']))
    expect(stub.calls.length).toBe(reads)
  })

  it('TC-C-2479 in Thai the groups are named by the Thai labels and Not set', async () => {
    await withLanguage('th', async () => {
      renderApp('/concentration?lens=ceoStyle', apiFor())
      expect(await screen.findByRole('button', { name: /พลิกฟื้นกิจการ/ }, { timeout: 8000 })).toBeInTheDocument()
      expect(screen.getAllByRole('row').slice(1)).toHaveLength(4)
    })
  })
})
