import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { chainIdFor } from '@/test/stock-fixtures'
import { chainRegion, openChains, VCM, vcmServer } from './cases-helpers'
import { chainNav } from './graph-cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.clearAllMocks())

const titles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)

describe('TC-C-1300..1306 the chains page, Lanes', () => {
  it('TC-C-1300 the header holds New chain then See concentration, and New chain is enabled', async () => {
    await openChains('/chains', vcmServer())

    const header = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement
    const actions = within(header).getAllByRole('button').concat(within(header).getAllByRole('link'))
    const newChain = screen.getByRole('button', { name: 'New chain' })
    const concentration = screen.getByRole('link', { name: 'See concentration' })

    expect(actions).toContain(newChain)
    expect(newChain).not.toHaveAttribute('aria-disabled')
    expect(newChain.compareDocumentPosition(concentration) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(newChain.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('group', { name: 'View' })).toBeInTheDocument()
  })

  it('TC-C-1301 each chain is a region with Add stocks, Stocks and a menu; entries have a link then a menu; no v1.0 leftovers', async () => {
    await openChains('/chains', vcmServer())
    const ai = chainRegion(VCM.ai)

    const add = within(ai).getByRole('button', { name: 'Add stocks' })
    const stocks = within(ai).getByRole('link', { name: 'Stocks' })
    const menu = within(ai).getByRole('button', { name: 'Actions for AI & Semis' })

    expect(menu).toHaveAttribute('aria-haspopup', 'menu')
    expect(add.compareDocumentPosition(stocks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(stocks.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(ai).getByRole('button', { name: 'Add stocks to Upstream' })).toBeInTheDocument()
    const nvda = within(ai).getByRole('link', { name: /^NVDA/ })
    const nvdaMenu = within(ai).getByRole('button', { name: 'Actions for NVDA' })
    expect(nvda.contains(nvdaMenu)).toBe(false)
    expect(nvda.compareDocumentPosition(nvdaMenu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText('Also spelled')).toBeNull()
    expect(screen.queryByRole('link', { name: /Set position/ })).toBeNull()
    expect(within(chainRegion(VCM.gaming)).getByRole('link', { name: /^NVDA/ })).toBeInTheDocument()
  })

  it('TC-C-1303 cards follow the saved order, not size, and a re-read reorders them', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)

    expect(titles()).toEqual([VCM.ai, VCM.oil, VCM.gaming, VCM.ev])

    await userEvent.click(within(chainRegion(VCM.gaming)).getByRole('button', { name: 'Actions for Gaming' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }))
    await waitFor(() => expect(titles()).toEqual([VCM.ai, VCM.gaming, VCM.oil, VCM.ev]))

    await userEvent.click(screen.getByRole('button', { name: 'Graph' }))
    const order = () => [VCM.ai, VCM.gaming, VCM.oil, VCM.ev].map((n) => within(chainNav()).getAllByRole('link').findIndex((l) => l.textContent?.startsWith(n)))
    await waitFor(() => expect(order()).toEqual([0, 1, 2, 3]))
  })

  it('TC-C-1304 narrowing hides empty chains with a status note, and Clear all brings them back', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    expect(screen.getByText('No stocks yet')).toBeInTheDocument()
    expect(screen.queryByText(/have no stocks in this view|has no stocks in this view/)).toBeNull()
    const before = stub.calls.length

    await userEvent.type(screen.getByRole('searchbox'), 'nvda')

    await waitFor(() => expect(titles()).toEqual([VCM.ai, VCM.gaming]))
    expect(screen.getByText('2 chains have no stocks in this view.')).toBeInTheDocument()
    expect(stub.calls.length).toBe(before)
    await userEvent.clear(screen.getByRole('searchbox'))
    await waitFor(() => expect(titles()).toEqual([VCM.ai, VCM.oil, VCM.gaming, VCM.ev]))
  })
})

describe('TC-C-1302 the description of a chain', () => {
  const server = (description: string | null) => {
    const stub = vcmServer()
    const first = stub.chainRows()[0]
    if (first) stub.chainRows()[0] = { ...first, description }
    return stub
  }

  it.each([
    ['one line', 'Compute and memory.', false],
    ['three lines', 'a\nb\nc', false],
    ['four lines', 'a\nb\nc\nd', true],
    ['500 code points of one word', 'x'.repeat(500), true],
  ])('TC-C-1302 %s: More is offered only when the text is cut, and it toggles', async (_label, text, cut) => {
    await openChains('/chains', server(text))
    const region = chainRegion(VCM.ai)
    const paragraph = within(region).getByText((_, el) => el?.tagName === 'P' && el.textContent === text)

    expect(paragraph).toHaveClass('whitespace-pre-line', 'break-words')
    const more = within(region).queryByRole('button', { name: 'More' })
    expect(Boolean(more)).toBe(cut)
    if (!more) return
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(paragraph).toHaveClass('line-clamp-3')
    await userEvent.click(more)
    const less = within(region).getByRole('button', { name: 'Less' })
    expect(less).toHaveAttribute('aria-expanded', 'true')
    expect(less).toHaveFocus()
    expect(paragraph).not.toHaveClass('line-clamp-3')
  })

  it('TC-C-1302 markup in a description is shown as text, and a chain without one renders no paragraph', async () => {
    await openChains('/chains', server('<b>x</b> and <img src=x onerror=alert(1)>'))

    const region = chainRegion(VCM.ai)
    expect(within(region).getByText('<b>x</b> and <img src=x onerror=alert(1)>')).toBeInTheDocument()
    expect(region.querySelector('b')).toBeNull()
    expect(region.querySelector('img')).toBeNull()
    expect(chainRegion(VCM.oil).querySelector('p.whitespace-pre-line')).toBeNull()
  })
})

describe('TC-C-1305 the empty states', () => {
  it('TC-C-1305 (a) no chains and stocks: the empty state with New chain and a link to the stocks with no chain', async () => {
    const stub = vcmServer()
    for (const stock of stub.rows()) stock.chains = []
    stub.setRows(stub.rows().map((s) => ({ ...s, chains: [] })))
    stub.chainRows().length = 0
    await openChains('/chains', stub)

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(await screen.findByText('No value chains yet')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'New chain' }).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('link', { name: 'Show the 12 stocks with no chain' })).toHaveAttribute('href', '/stocks?valueChain=')
  })

  it('TC-C-1305 (b) chains but no stock: every chain is empty and Add stocks says why it is disabled', async () => {
    const { serverApi } = await import('./cases-helpers')
    const stub = serverApi([], undefined, undefined, [
      { id: chainIdFor('One'), name: 'One', description: null, order: 0 },
      { id: chainIdFor('Two'), name: 'Two', description: null, order: 1 },
    ])
    await openChains('/chains', stub)

    expect(titles()).toEqual(['One', 'Two'])
    for (const name of ['One', 'Two']) {
      const add = within(chainRegion(name)).getByRole('button', { name: 'Add stocks' })
      expect(add).toBeDisabled()
    }
    expect(screen.getAllByText('Add stocks to your account first.').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('TC-C-1305 (d) chains with stocks of which some have no chain: the chain cards and the no-chain note with Show them', async () => {
    await openChains('/chains', vcmServer())

    expect(titles()).toHaveLength(4)
    expect(screen.getByText('2 stocks in view have no value chain.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Show them' })).toHaveAttribute('href', '/stocks?valueChain=')
  })
})

describe('TC-C-1306 figures over the memberships', () => {
  it('TC-C-1306 counts, held counts and values per chain and lane; a stock in two chains counts in each', async () => {
    await openChains('/chains', vcmServer())

    const ai = chainRegion(VCM.ai)
    const gaming = chainRegion(VCM.gaming)
    expect(ai).toHaveTextContent('6 stocks')
    expect(ai).toHaveTextContent('4 held')
    const upstream = within(ai).getByRole('region', { name: /Upstream/ })
    expect(upstream).toHaveTextContent('2 stocks')
    expect(upstream).toHaveTextContent('1 held')
    expect(gaming).toHaveTextContent('2 stocks')
    expect(gaming).toHaveTextContent('1 held')
    expect(within(gaming).getByRole('link', { name: /^NVDA/ })).toHaveTextContent('฿36,500.00')
    expect(within(ai).getByRole('link', { name: /^NVDA/ })).toHaveTextContent('฿36,500.00')
    expect(within(chainRegion(VCM.ai)).queryByRole('region', { name: /No position/ })).toBeNull()
    expect(within(chainRegion(VCM.oil)).getByRole('region', { name: /No position/ })).toBeInTheDocument()
    expect(within(ai).getByRole('region', { name: /Integrated/ })).toBeInTheDocument()
  })

  it('TC-C-1306 a USD holding without a saved rate is named in a note', async () => {
    await openChains('/chains', vcmServer({ concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null, language: null }))

    expect(await screen.findByText(/USD holdings are left out of values until you save a rate/)).toBeInTheDocument()
  })
})
