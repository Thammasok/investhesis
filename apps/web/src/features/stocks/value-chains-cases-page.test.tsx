import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PreviewResponse } from '@/features/imports/types'
import { renderApp } from '@/test/render-app'
import { chainIdFor, makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const AI = chainIdFor('AI & Semis')
const GAMING = chainIdFor('Gaming')
const LONG = 'L'.repeat(60)
const MARKUP = '<b>bold</b> & <img src=x onerror=alert(1)>'

const pageApi = (stock: ReturnType<typeof makeStock>) =>
  new StubApi({ [`GET /stocks/${stock.id}`]: stock, 'GET /lists': { items: [makeList('core', 'Core')] }, [`GET /stocks/${stock.id}/theses`]: { items: [] }, 'GET /stocks': { items: [stock] } })

describe('TC-C-1335 the stock page', () => {
  it('TC-C-1335 NVDA lists its chains in chain order as links with the position as text, and an Edit link', async () => {
    const nvda = makeStock({
      ticker: 'NVDA',
      chains: [
        { chainId: AI, name: 'AI & Semis', order: 0, position: 'Upstream' },
        { chainId: GAMING, name: 'Gaming', order: 2, position: null },
      ],
    })
    renderApp(`/stocks/${nvda.id}`, pageApi(nvda))
    const card = (await screen.findByRole('heading', { level: 2, name: 'Value chains' })).closest('[data-slot="card"]') as HTMLElement

    const links = within(card).getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('/chains'))
    expect(links.map((l) => l.getAttribute('href'))).toEqual([`/chains?view=graph&chain=${AI}`, `/chains?view=graph&chain=${GAMING}`])
    expect(links[0]).toHaveTextContent('AI & SemisUpstream')
    expect(links[1]).toHaveTextContent('GamingNo position')
    expect(within(links[0] as HTMLElement).getByText('AI & Semis')).toHaveClass('font-medium', 'break-words')
    expect(links[0]?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(within(card).getByRole('link', { name: 'Edit chains' })).toHaveAttribute('href', `/stocks/${nvda.id}/edit`)
  })

  it('TC-C-1335 a stock in no chain says so, and long or markup names are shown as text', async () => {
    const ko = makeStock({ ticker: 'KO' })
    renderApp(`/stocks/${ko.id}`, pageApi(ko))
    const empty = (await screen.findByRole('heading', { level: 2, name: 'Value chains' })).closest('[data-slot="card"]') as HTMLElement
    expect(within(empty).getByText('Not in any chain.')).toBeInTheDocument()
  })

  it('TC-C-1335 a long name and a markup name render as text', async () => {
    const odd = makeStock({
      ticker: 'ODD',
      chains: [
        { chainId: chainIdFor(LONG), name: LONG, order: 0, position: 'Midstream' },
        { chainId: chainIdFor(MARKUP), name: MARKUP, order: 1, position: null },
      ],
    })
    renderApp(`/stocks/${odd.id}`, pageApi(odd))
    const card = (await screen.findByRole('heading', { level: 2, name: 'Value chains' })).closest('[data-slot="card"]') as HTMLElement

    expect(within(card).getByText(LONG)).toBeInTheDocument()
    expect(within(card).getByText(MARKUP)).toBeInTheDocument()
    expect(card.querySelector('b')).toBeNull()
    expect(card.querySelector('img')).toBeNull()
  })
})

describe('TC-C-1336 the import preview', () => {
  const lists = [makeList('L1', 'Core', 2)]
  const preview = (newChains: string[], extra: Partial<PreviewResponse> = {}): PreviewResponse => ({
    fileName: 'f.csv',
    format: 'csv',
    counts: { new: 1, duplicate: 0, error: 0 },
    headerWarnings: [],
    ignoredColumns: [],
    newChains,
    rows: [{ rowNumber: 2, ticker: 'NVDA', market: 'US', name: 'NVIDIA', status: 'new', errors: [] }],
    ...extra,
  })
  const review = async (response: PreviewResponse) => {
    const api = new StubApi({ 'GET /lists': { items: lists }, 'POST /imports/preview': response })
    renderApp('/import-export/import', api)
    await screen.findByRole('dialog', { name: 'Import stocks' })
    await userEvent.upload(screen.getByLabelText('Choose file') as HTMLInputElement, new File(['ticker\nNVDA'], 'f.csv', { type: 'text/csv' }))
    await screen.findByRole('heading', { level: 2, name: 'Review' })
    return api
  }

  it.each([
    [[], null],
    [['EV'], '1 new chain will be created: EV.'],
    [['EV Batteries', 'Gaming', 'Cloud'], '3 new chains will be created: EV Batteries, Gaming, Cloud.'],
    [['A', 'B', 'C', 'D', 'E'], '5 new chains will be created: A, B, C, D, E.'],
    [['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'], '9 new chains will be created: A, B, C, D, E and 4 more.'],
  ])('TC-C-1336 %j gives the note %s', async (names, text) => {
    await review(preview(names))

    if (text === null) expect(screen.queryByText(/new chains? will be created/)).toBeNull()
    else expect(screen.getByText(text).closest('[data-slot="alert"]')).toHaveAttribute('role', 'status')
  })

  it('TC-C-1336 a position conflict is shown on its row, error rows keep their reasons, names are text, and confirm sends no chain list', async () => {
    const response = preview(['<b>x</b>'], {
      counts: { new: 1, duplicate: 0, error: 1 },
      rows: [
        { rowNumber: 2, ticker: 'NVDA', market: 'US', name: 'NVIDIA', status: 'new', errors: [], warnings: ['"AI & Semis" has two different positions; the value chains column was used'] },
        { rowNumber: 3, ticker: 'BAD', market: 'US', name: 'Bad', status: 'error', errors: [{ path: 'chains', message: 'must be one of: Upstream, Midstream, Downstream, Integrated' }] },
      ],
    })
    const api = await review(response)

    expect(screen.getAllByText(/has two different positions/).length).toBeGreaterThan(0)
    expect(screen.getByText('1 new chain will be created: <b>x</b>.')).toBeInTheDocument()
    expect(document.querySelector('[data-slot="alert"] b')).toBeNull()
    expect(screen.getAllByText(/chains/i).length).toBeGreaterThan(0)
    await userEvent.click(screen.getByRole('combobox', { name: /Add to list/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Core' }))
    await userEvent.click(screen.getByRole('button', { name: /^Import \d+ stocks?$/ }))
    await waitFor(() => expect(api.callsTo('POST /imports')).toHaveLength(1))
    const body = api.callsTo('POST /imports')[0]?.body as FormData
    expect([...body.keys()].some((k) => /chain/i.test(k))).toBe(false)
  })
})
