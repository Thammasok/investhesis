import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiOf, entryLink, openChains, stockOf } from './cases-helpers'
import { canvas, chainOf, mediaFor } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

afterEach(() => vi.restoreAllMocks())

const STAMP = '2026-12-04T00:00:00.000Z'
const rel = (id: string, from: string, to: string, extra: { kind?: 'supplies' | 'competes'; criticality?: string; role?: string } = {}) => ({
  id,
  kind: extra.kind ?? 'supplies',
  fromId: `s-${from}`,
  toId: `s-${to}`,
  role: extra.role ?? null,
  criticality: extra.criticality ?? null,
  segment: null,
  note: null,
  createdAt: STAMP,
  updatedAt: STAMP,
})

/** TC-U-1509: MU→NVDA and NVDA→MSFT are inside the chain; TSM→NVDA and AMD~NVDA lead out of it; nine more go to outside companies. */
function dataset() {
  const stocks = [
    ...chainOf('AI & Semis', [
      ['MU', 'Upstream'],
      ['NVDA', 'Midstream'],
      ['MSFT', 'Downstream'],
      ['XOM', 'Downstream'],
    ]),
    stockOf('TSM'),
    stockOf('AMD'),
  ]
  const api = apiOf(stocks)
  api.on('GET /relations', {
    relations: [
      rel('r1', 'MU', 'NVDA', { criticality: 'high', role: 'HBM' }),
      rel('r2', 'NVDA', 'MSFT', { criticality: 'very_high' }),
      rel('r3', 'TSM', 'NVDA', { criticality: 'very_high' }),
      rel('r4', 'AMD', 'NVDA', { kind: 'competes' }),
    ],
    outsideCounts: { 's-NVDA': 9 },
  })
  return api
}

const search = (router: { state: { location: { search: string } } }) => router.state.location.search
const switchEl = () => screen.getByRole('switch', { name: 'Show relations' })

describe('relations on the chains page', () => {
  it('TC-U-1556 rel=1 is read and written with replace; another value is a note and off', async () => {
    const { router } = await openChains('/chains?view=graph', dataset())
    await canvas('AI & Semis')
    expect(switchEl()).toHaveAttribute('aria-checked', 'false')
    const before = router.state.historyAction
    await userEvent.click(switchEl())
    await waitFor(() => expect(search(router)).toContain('rel=1'))
    expect(router.state.historyAction).toBe('REPLACE')
    expect(before).not.toBeUndefined()
    // The address changes before the switch redraws; a click before that would turn it on again.
    await waitFor(() => expect(switchEl()).toHaveAttribute('aria-checked', 'true'))
    await userEvent.click(switchEl())
    await waitFor(() => expect(search(router)).not.toContain('rel'))
    expect(switchEl()).toHaveFocus()
  })

  it('TC-U-1556 (b) an unknown rel value shows a note and leaves the address as it is', async () => {
    const { router } = await openChains('/chains?view=graph&rel=yes', dataset())
    await canvas('AI & Semis')
    expect(await screen.findByText(/“yes” is not a relations setting; relations are off\./)).toBeInTheDocument()
    expect(switchEl()).toHaveAttribute('aria-checked', 'false')
    expect(search(router)).toBe('?view=graph&rel=yes')
  })

  it('TC-U-1557 turning the switch on and changing the search send no request', async () => {
    const api = dataset()
    await openChains('/chains?view=graph', api)
    await canvas('AI & Semis')
    const before = api.calls.length
    await userEvent.click(switchEl())
    await userEvent.type(screen.getByRole('searchbox'), 'NV')
    await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue('NV'))
    expect(api.calls.length).toBe(before)
  })

  it('TC-U-1558 the note counts the arrows and what leads out; the list gives them as text with links', async () => {
    await openChains('/chains?view=graph&rel=1', dataset())
    await canvas('AI & Semis')
    expect(await screen.findByText('2 relations shown · 11 lead outside this chain.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Relations in this chain \(2\)/ }))
    const items = (await screen.findAllByRole('listitem')).filter((li) => /supplies/.test(li.textContent ?? '')).map((li) => li.textContent)
    expect(items).toEqual(['MU supplies NVDA · HBM · High', 'NVDA supplies MSFT · Very high'])
    const first = (await screen.findAllByRole('listitem')).find((li) => li.textContent?.startsWith('MU supplies')) as HTMLElement
    expect(within(first).getByRole('link', { name: 'MU' })).toHaveAttribute('href', '/stocks/s-MU')
  })

  it('TC-U-1559 Lanes show how many relations a stock has with others in the chain, and nothing when none', async () => {
    await openChains('/chains', dataset())
    const entry = entryLink
    expect(entry('NVDA')).toHaveTextContent('1 supplier · 1 customer in this chain')
    expect(entry('MU')).toHaveTextContent('1 customer in this chain')
    expect(entry('XOM')).not.toHaveTextContent('in this chain')
  })

  it('TC-U-1560 below 768 px the switch is hidden, Lanes show and rel stays in the address', async () => {
    vi.stubGlobal('matchMedia', mediaFor(360))
    const { router } = await openChains('/chains?view=graph&rel=1', dataset())
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^Graph of/ })).not.toBeInTheDocument()
    expect(await screen.findByText(/graph needs a wider screen/i)).toBeInTheDocument()
    expect(search(router)).toBe('?view=graph&rel=1')
  })
})
