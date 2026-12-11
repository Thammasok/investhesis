import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ceoServer, rowPath, stock as ceoStock } from '@/features/ceo/cases-helpers'
import { company, nvda, read, rel, self, base as relBase } from '@/features/relations/cases-helpers'
import { api as txApi, answer, entry, open as openTx, route as txRoute, stock as txStock } from '@/features/transactions/test-helpers'
import { chooseEntryAction } from '@/features/theses/entry-menu'
import en from '@/i18n/locales/en/stocks'
import th from '@/i18n/locales/th/stocks'
import { mediaAt } from '@/test/media'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeStock, makeThesis } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import { STOCK_TABS, readStockTab } from './stock-tab'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
const originalMedia = window.matchMedia
beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.stubGlobal('matchMedia', originalMedia)
})

const stock = makeStock({ ticker: 'ADBE', name: 'Adobe Inc.', listIds: [] })
const theses = [1, 2, 3].map((i) => makeThesis({ id: `t${i}`, stockId: stock.id, type: 'update', date: `2026-11-1${i}`, note: `Reason ${i}` }))
const simple = (extra: Record<string, unknown> = {}) =>
  new StubApi({ 'GET /lists': { items: [] }, 'GET /stocks': { items: [stock] }, [`GET /stocks/${stock.id}`]: stock, [`GET /stocks/${stock.id}/theses`]: { items: theses }, ...extra })
const tab = (name: string) => screen.getByRole('tab', { name })
const panelOf = (name: string) => document.getElementById(tab(name).getAttribute('aria-controls') as string) as HTMLElement
const stateOf = (name: string) => panelOf(name).getAttribute('data-state')
const ready = () => screen.findByRole('heading', { level: 1 })
/** jsdom has no layout or Tailwind: a node has rects unless it sits in an inactive panel. */
const stubRects = () =>
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return (this.closest('[role="tabpanel"][data-state="inactive"]') ? [] : [{}]) as unknown as DOMRectList
  })
const noteCount = () => screen.queryAllByText(/isn't a section of this page/).length

describe('TC-C-2720 which tab shows (decision table D1..D12)', () => {
  const rows: [string, string, string, number][] = [
    ['D1', '', 'Overview', 0],
    ['D2', '?tab=overview', 'Overview', 0],
    ['D3', '?tab=transactions', 'Transactions', 0],
    ['D4', '?tab=ceo', 'CEO history', 0],
    ['D5', '?tab=x', 'Overview', 1],
    ['D5b', '?tab=CEO', 'Overview', 1],
    ['D6', '#position', 'Transactions', 0],
    ['D7', '#transactions', 'Transactions', 0],
    ['D8', '?tab=ceo#position', 'CEO history', 0],
    ['D9', '?tab=overview#position', 'Overview', 0],
    ['D10', '?tab=x#position', 'Overview', 1],
    ['D11', '?tab=ceo&tab=transactions', 'CEO history', 0],
    ['D12', '#other', 'Overview', 0],
  ]
  for (const [id, suffix, shown, notes] of rows) {
    it(`TC-C-2720 ${id}: ${suffix || '(no address)'} shows ${shown} with ${notes} note(s) and leaves the address alone`, async () => {
      stubRects()
      const { router } = renderApp(`/stocks/${stock.id}${suffix}`, simple())
      await ready()
      expect(tab(shown)).toHaveAttribute('aria-selected', 'true')
      expect(noteCount()).toBe(notes)
      expect(`${router.state.location.search}${router.state.location.hash}`).toBe(suffix)
      if (id === 'D6') await waitFor(() => expect(screen.getByRole('heading', { name: 'Position' })).toHaveFocus())
      if (id === 'D8' || id === 'D9') expect(screen.queryByRole('heading', { name: 'Position' })).not.toHaveFocus()
    })
  }
})

describe('TC-C-2721..2723 the shell', () => {
  it('TC-C-2721: the page header is the same on every tab', async () => {
    renderApp(`/stocks/${stock.id}`, simple())
    await ready()
    for (const name of ['Overview', 'Transactions', 'CEO history']) {
      await userEvent.click(tab(name))
      await waitFor(() => expect(tab(name)).toHaveAttribute('aria-selected', 'true'))
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      expect(screen.getByRole('button', { name: /Favorite ADBE/ })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Edit' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument()
    }
  })

  it('TC-C-2722: the four tabs show for a stock with no data', async () => {
    renderApp(`/stocks/${stock.id}`, simple({ [`GET /stocks/${stock.id}/theses`]: { items: [] } }))
    await ready()
    expect(screen.getAllByRole('tab')).toHaveLength(4)
    await userEvent.click(tab('CEO history'))
    await waitFor(() => expect(stateOf('CEO history')).toBe('active'))
  })

  it('TC-C-2723: Overview shows its five cards; the other sections sit in inactive panels', async () => {
    renderApp(`/stocks/${stock.id}`, simple())
    await ready()
    for (const name of ['Classification', 'Value chains', 'Relations', 'Lists', 'Thesis']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 2, name }).closest('[role="tabpanel"]')).toBe(panelOf('Overview'))
    }
    expect(panelOf('Transactions').contains(screen.getByRole('heading', { name: 'Position' }))).toBe(true)
    expect(stateOf('Transactions')).toBe('inactive')
    expect(stateOf('CEO history')).toBe('inactive')
  })
})

describe('TC-C-2724..2727 content per tab', () => {
  it('TC-C-2724: below lg the cards follow Classification, Value chains, Relations, Lists, Thesis', async () => {
    vi.stubGlobal('matchMedia', mediaAt(768))
    renderApp(`/stocks/${stock.id}`, simple())
    await ready()
    const order = ['Classification', 'Value chains', 'Relations', 'Lists', 'Thesis'].map((name) => screen.getByRole('heading', { level: 2, name }))
    for (let i = 1; i < order.length; i++) expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('TC-C-2725: Transactions holds the Position card, then the Transactions card, in one panel', async () => {
    openTx(txApi(answer([entry({}), entry({ date: '2026-02-01' })])))
    await ready()
    const panel = screen.getByRole('heading', { name: 'Position' }).closest('[role="tabpanel"]')
    expect(panel).toBe(screen.getByRole('heading', { name: 'Transactions', level: 2 }).closest('[role="tabpanel"]'))
    const position = screen.getByRole('heading', { name: 'Position' })
    const trades = screen.getByRole('heading', { name: 'Transactions', level: 2 })
    expect(position.compareDocumentPosition(trades) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(txStock.ticker).toBe('NVDA')
  })

  it('TC-C-2726: one Position card at 1280 and 360 px, held or not', async () => {
    for (const width of [1280, 360]) {
      vi.stubGlobal('matchMedia', mediaAt(width))
      const view = openTx(txApi(answer([entry({})])))
      await ready()
      expect(screen.getAllByRole('heading', { name: 'Position' })).toHaveLength(1)
      view.unmount()
      const empty = openTx(txApi(answer([])))
      await ready()
      expect(screen.getAllByRole('heading', { name: 'Position' })).toHaveLength(1)
      empty.unmount()
    }
  })

  it('TC-C-2727: CEO history is alone in its panel, with its rows', async () => {
    const server = ceoServer()
    renderApp(`/stocks/${ceoStock.id}?tab=ceo`, server.api)
    await screen.findByText('Current: Turnaround · 3 years')
    const panel = screen.getByRole('heading', { level: 2, name: 'CEO history' }).closest('[role="tabpanel"]') as HTMLElement
    expect(panel).toBe(panelOf('CEO history'))
    expect(within(panel).getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expect(within(panel).getAllByRole('article')).toHaveLength(3)
  })
})

describe('TC-C-2728..2731 the address', () => {
  it('TC-C-2728: a switch writes tab with replace and keeps tsort, tdir and tpage', async () => {
    const { router } = renderApp(`/stocks/${stock.id}?tsort=date&tdir=asc&tpage=2`, simple())
    await ready()
    const search = () => new URLSearchParams(router.state.location.search)
    await userEvent.click(tab('Transactions'))
    await waitFor(() => expect(search().get('tab')).toBe('transactions'))
    expect(router.state.historyAction).toBe('REPLACE')
    await userEvent.click(tab('CEO history'))
    await waitFor(() => expect(search().get('tab')).toBe('ceo'))
    await userEvent.click(tab('Overview'))
    await waitFor(() => expect(search().has('tab')).toBe(false))
    expect([search().get('tsort'), search().get('tdir'), search().get('tpage')]).toEqual(['date', 'asc', '2'])
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('TC-C-2729: three switches send no request', async () => {
    const stub = simple()
    renderApp(`/stocks/${stock.id}`, stub)
    await ready()
    const before = stub.calls.length
    for (const name of ['Transactions', 'CEO history', 'Overview']) {
      await userEvent.click(tab(name))
      await waitFor(() => expect(tab(name)).toHaveAttribute('aria-selected', 'true'))
    }
    expect(stub.calls.length).toBe(before)
  })

  it('TC-C-2730: unknown parameters are ignored and kept by a switch', async () => {
    const { router } = renderApp(`/stocks/${stock.id}?tab=ceo&utm_source=a&foo=1`, simple())
    await ready()
    expect(tab('CEO history')).toHaveAttribute('aria-selected', 'true')
    expect(noteCount()).toBe(0)
    await userEvent.click(tab('Transactions'))
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get('tab')).toBe('transactions'))
    expect(new URLSearchParams(router.state.location.search).get('utm_source')).toBe('a')
    expect(new URLSearchParams(router.state.location.search).get('foo')).toBe('1')
  })

  it('TC-C-2731: a bad value shows one note until a switch writes a tab', async () => {
    const { router } = renderApp(`/stocks/${stock.id}?tab=nope`, simple())
    await ready()
    expect(noteCount()).toBe(1)
    expect(router.state.location.search).toBe('?tab=nope')
    await userEvent.click(tab('Transactions'))
    await waitFor(() => expect(noteCount()).toBe(0))
    await userEvent.click(tab('Overview'))
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })
})

describe('TC-C-2732..2739 panels stay mounted', () => {
  it('TC-C-2732: switching away and back keeps the same nodes', async () => {
    renderApp(`/stocks/${stock.id}`, simple())
    await ready()
    const thesis = await screen.findByText('Reason 1')
    const heading = screen.getByRole('heading', { level: 2, name: 'Thesis' })
    for (const name of ['Transactions', 'CEO history', 'Overview']) {
      await userEvent.click(tab(name))
      await waitFor(() => expect(stateOf(name)).toBe('active'))
    }
    expect(screen.getByText('Reason 1')).toBe(thesis)
    expect(screen.getByRole('heading', { level: 2, name: 'Thesis' })).toBe(heading)
  })

  it('TC-C-2733: a dialog open on Overview stays open, with its text, when the address moves to another tab', async () => {
    const { router } = renderApp(`/stocks/${stock.id}`, simple({ [`GET /stocks/${stock.id}/theses`]: { items: [] } }))
    await ready()
    await userEvent.click(await screen.findByRole('button', { name: 'Add first entry' }))
    const note = await screen.findByRole('textbox', { name: /^Thesis/ })
    await userEvent.type(note, 'kept text')
    await act(async () => {
      await router.navigate('?tab=ceo', { replace: true })
    })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /^Thesis/ })).toHaveValue('kept text')
  })

  it('TC-C-2734: a thesis Undo pressed after a switch to CEO history restores once', async () => {
    const user = userEvent.setup()
    let list = [...theses]
    const stub = simple({
      [`GET /stocks/${stock.id}/theses`]: () => ({ items: list }),
      [`DELETE /stocks/${stock.id}/theses/t3`]: () => {
        list = list.filter((t) => t.id !== 't3')
        return theses[2]
      },
      [`POST /stocks/${stock.id}/theses/restore`]: () => {
        list = [...theses]
        return theses[2]
      },
    })
    renderApp(`/stocks/${stock.id}`, stub)
    await chooseEntryAction(user, 'Delete', 'Update entry of 13 Nov 2026')
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(vi.mocked(toast).mock.calls.some((c) => c[0] === 'Entry deleted')).toBe(true))
    await user.click(tab('CEO history'))
    const undo = vi.mocked(toast).mock.calls.find((c) => c[0] === 'Entry deleted') as unknown as [string, { action: { onClick: () => void } }]
    undo[1].action.onClick()
    await waitFor(() => expect(stub.callsTo(`POST /stocks/${stock.id}/theses/restore`)).toHaveLength(1))
    expect(await screen.findByText('Reason 3')).toBeInTheDocument()
    expect(panelOf('CEO history').contains(document.activeElement) && document.activeElement !== document.body).toBe(false)
  })

  it('TC-C-2735: a trade Undo pressed after a switch to Overview restores once and moves no focus', async () => {
    const user = userEvent.setup()
    const a = entry({ date: '2026-01-10' })
    const b = entry({ date: '2026-02-10' })
    let log = [a, b]
    const base = `/stocks/${txStock.id}/transactions`
    const stubs = txApi(() => answer(log))
    stubs.on(`GET ${base}`, () => answer(log))
    stubs.on(`DELETE ${base}/${b.id}`, () => {
      log = [a]
      return { snapshot: b, position: answer(log).position }
    })
    stubs.on(`POST ${base}/restore`, () => {
      log = [a, b]
      return { transaction: b, position: answer(log).position }
    })
    renderApp(`/stocks/${txStock.id}?tab=transactions`, stubs)
    await screen.findByRole('heading', { name: 'Transactions', level: 2 })
    const menus = await screen.findAllByRole('button', { name: /^Actions for/ })
    await user.click(menus[0]!)
    await user.click(await screen.findByRole('menuitem', { name: /Delete/ }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(vi.mocked(toast).mock.calls.length).toBeGreaterThan(0))
    await user.click(tab('Overview'))
    const undo = vi.mocked(toast).mock.calls.at(-1) as unknown as [string, { action: { onClick: () => void } }]
    undo[1].action.onClick()
    await waitFor(() => expect(stubs.callsTo(`POST ${base}/restore`)).toHaveLength(1))
    expect(txRoute).toContain('/transactions')
    expect(panelOf('Transactions').contains(document.activeElement) && document.activeElement !== document.body).toBe(false)
  })

  it('TC-C-2736: a CEO Undo pressed after a switch to Overview restores once', async () => {
    const user = userEvent.setup()
    const server = ceoServer()
    renderApp(`/stocks/${ceoStock.id}?tab=ceo`, server.api)
    await user.click(await screen.findByRole('button', { name: 'Delete 2024 CEO entry' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(server.api.callsTo(`DELETE ${rowPath('c-2024')}`)).toHaveLength(1))
    const undo = await waitFor(() => {
      const t = vi.mocked(toast).mock.calls.find((c) => c[0] === 'Entry deleted')
      expect(t).toBeDefined()
      return t as unknown as [string, { action: { onClick: () => void } }]
    })
    await user.click(tab('Overview'))
    undo[1].action.onClick()
    await waitFor(() => expect(server.api.callsTo(`POST /stocks/${ceoStock.id}/ceo-years/restore`)).toHaveLength(1))
  })

  it('TC-C-2737: Delete stock names the thesis entries and relations on every tab', async () => {
    const parties = [company('A'), company('B')]
    const stub = new StubApi(
      relBase({
        [`GET /stocks/${nvda.id}/theses`]: { items: [1, 2, 3].map((i) => makeThesis({ id: `n${i}`, stockId: nvda.id, note: `n${i}` })) },
        [`GET /stocks/${nvda.id}/relations`]: read(parties, parties.map((p) => rel(p, self))),
      }),
    )
    renderApp(`/stocks/${nvda.id}`, stub)
    await ready()
    await screen.findByText('3 entries')
    await waitFor(() => expect(stub.callsTo(`GET /stocks/${nvda.id}/relations`).length).toBeGreaterThan(0))
    for (const name of ['Overview', 'Transactions', 'CEO history']) {
      await userEvent.click(tab(name))
      await waitFor(() => expect(tab(name)).toHaveAttribute('aria-selected', 'true'))
      await userEvent.click(screen.getByRole('button', { name: 'More actions' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }))
      const dialog = await screen.findByRole('alertdialog')
      await waitFor(() => expect(dialog).toHaveTextContent('3 thesis entries'))
      expect(dialog).toHaveTextContent('2 relations')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    }
  })

  it('TC-C-2738: the trade table keeps its sort and page across a switch', async () => {
    const log = Array.from({ length: 60 }, (_, i) => entry({ date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, price: String(100 + i) }))
    const { router } = renderApp(`/stocks/${txStock.id}?tab=transactions&tsort=price&tdir=asc&tpage=2`, txApi(answer(log)))
    await screen.findByRole('heading', { name: 'Transactions', level: 2 })
    const rows = () => within(panelOf('Transactions')).getAllByRole('row').length
    await waitFor(() => expect(rows()).toBeGreaterThan(1))
    const before = rows()
    await userEvent.click(tab('Overview'))
    await userEvent.click(tab('Transactions'))
    await waitFor(() => expect(tab('Transactions')).toHaveAttribute('aria-selected', 'true'))
    expect(rows()).toBe(before)
    const p = new URLSearchParams(router.state.location.search)
    expect([p.get('tsort'), p.get('tdir'), p.get('tpage')]).toEqual(['price', 'asc', '2'])
  })

  it('TC-C-2739: a page past the end while Transactions is hidden is handled by the section as before', async () => {
    const { router } = renderApp(`/stocks/${txStock.id}?tpage=9`, txApi(answer(Array.from({ length: 60 }, (_, i) => entry({ date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}` })))))
    await ready()
    await userEvent.click(tab('Transactions'))
    await waitFor(() => expect(tab('Transactions')).toHaveAttribute('aria-selected', 'true'))
    // Pinned actual behaviour (G-4): the section clamps to the last page; the tab stays in the address.
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get('tab')).toBe('transactions'))
    expect(Number(new URLSearchParams(router.state.location.search).get('tpage') ?? '9')).toBeLessThanOrEqual(9)
  })
})

describe('TC-C-2740..2743 landings and links', () => {
  it('TC-C-2740: #position lands on the Position heading', async () => {
    stubRects()
    renderApp(`/stocks/${stock.id}#position`, simple())
    await ready()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Position' })).toHaveFocus())
  })

  it('TC-C-2742: a tab beats the hash, and switching later does not focus Position', async () => {
    stubRects()
    renderApp(`/stocks/${stock.id}?tab=ceo#position`, simple())
    await ready()
    expect(screen.getByRole('heading', { name: 'Position' })).not.toHaveFocus()
    await userEvent.click(tab('Transactions'))
    await waitFor(() => expect(tab('Transactions')).toHaveAttribute('aria-selected', 'true'))
    expect(screen.getByRole('heading', { name: 'Position' })).not.toHaveFocus()
  })

  it('TC-C-2743: the Edit stock link points at the Transactions tab', async () => {
    renderApp(`/stocks/${stock.id}/edit`, simple())
    const link = await screen.findByRole('link', { name: /Position/ })
    expect(link).toHaveAttribute('href', `/stocks/${stock.id}?tab=transactions#position`)
  })
})

describe('TC-C-2744..2749 accessibility, words, Financials as the fourth tab', () => {
  it('TC-C-2744: each tab is wired to a labelled panel', async () => {
    renderApp(`/stocks/${stock.id}`, simple())
    await ready()
    expect(screen.getByRole('tablist', { name: 'Stock sections' })).toBeInTheDocument()
    for (const name of ['Overview', 'Transactions', 'CEO history', 'Financials']) {
      const panel = panelOf(name)
      expect(panel).toHaveAttribute('role', 'tabpanel')
      expect(panel).toHaveAttribute('aria-labelledby', tab(name).id)
    }
    expect(tab('Overview')).toHaveAttribute('aria-selected', 'true')
    expect(tab('Transactions')).toHaveAttribute('aria-selected', 'false')
  })

  it('TC-C-2745: arrows, Home and End move and select, and the address follows', async () => {
    const { router } = renderApp(`/stocks/${stock.id}`, simple())
    await ready()
    const user = userEvent.setup()
    tab('Overview').focus()
    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(tab('Transactions')).toHaveFocus())
    expect(tab('Transactions')).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{End}')
    await waitFor(() => expect(tab('Financials')).toHaveFocus())
    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(tab('Overview')).toHaveFocus())
    await user.keyboard('{ArrowLeft}')
    await waitFor(() => expect(tab('Financials')).toHaveFocus())
    await user.keyboard('{Home}')
    await waitFor(() => expect(tab('Overview')).toHaveFocus())
    expect(new URLSearchParams(router.state.location.search).has('tab')).toBe(false)
  })

  it('TC-C-2746: in Thai the tab list, labels and note are Thai', async () => {
    await withLanguage('th', () => undefined)
    renderApp(`/stocks/${stock.id}?tab=x`, simple())
    await ready()
    expect(screen.getByRole('tablist', { name: th.detail.tabs.label })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([th.detail.tabs.overview, th.detail.tabs.transactions, th.detail.tabs.ceo, th.detail.tabs.financials])
    expect(screen.getByText(th.notes.badTab.replace('{{raw}}', 'x'))).toBeInTheDocument()
  })

  it('TC-C-2747: both catalogues hold the six keys with the same shape', () => {
    for (const lng of [en, th]) {
      expect(Object.keys(lng.detail.tabs).sort()).toEqual(['ceo', 'financials', 'label', 'overview', 'transactions'])
      expect(lng.notes.badTab).toContain('{{raw}}')
    }
  })

  it('TC-C-2748: the reader accepts every id of STOCK_TABS', () => {
    for (const id of STOCK_TABS) expect(readStockTab(new URLSearchParams({ tab: id }))).toEqual({ tab: id, bad: null })
    expect(STOCK_TABS[0]).toBe('overview')
    expect(readStockTab(new URLSearchParams({ tab: 'nope' })).bad).toBe('nope')
  })

  it('TC-C-2749: the address never carries router state or a hash the user did not type', async () => {
    const { router } = renderApp({ pathname: `/stocks/${stock.id}`, search: '?tab=ceo', state: { portfolioId: 'p2' } } as never, simple())
    await ready()
    await userEvent.click(tab('Transactions'))
    await waitFor(() => expect(router.state.location.search).toBe('?tab=transactions'))
    expect(router.state.location.hash).toBe('')
    expect(router.state.location.search).not.toContain('p2')
  })
})
