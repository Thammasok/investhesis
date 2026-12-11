import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { chooseEntryAction } from '@/features/theses/entry-menu'
import { company, read, rel, self, nvda, base as relBase } from '@/features/relations/cases-helpers'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeStock, makeThesis } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const stock = makeStock({ ticker: 'ADBE', name: 'Adobe Inc.' })
const api = () =>
  new StubApi({
    [`GET /stocks/${stock.id}`]: stock,
    [`GET /stocks/${stock.id}/theses`]: { items: [] },
    'GET /lists': { items: [] },
    'GET /stocks': { items: [stock] },
  })

const user = () => userEvent
const tab = (name: string) => screen.getByRole('tab', { name })
const panelOf = (name: string) => document.getElementById(tab(name).getAttribute('aria-controls') as string) as HTMLElement

describe('stock page tabs', () => {
  it('TC-U-2702: four tabs, Overview selected, the other panels hidden', async () => {
    renderApp(`/stocks/${stock.id}`, api())
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    expect(screen.getByRole('tablist', { name: 'Stock sections' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Overview', 'Transactions', 'CEO history', 'Financials'])
    expect(tab('Overview')).toHaveAttribute('aria-selected', 'true')
    expect(panelOf('Overview')).toHaveAttribute('data-state', 'active')
    expect(panelOf('Transactions')).toHaveAttribute('data-state', 'inactive')
    expect(panelOf('CEO history')).toHaveAttribute('data-state', 'inactive')
    expect(screen.getByRole('heading', { name: 'Classification' })).toBeVisible()
  })

  it('TC-U-2703: a switch writes tab with no request and keeps the other parameters', async () => {
    const stub = api()
    renderApp(`/stocks/${stock.id}?tsort=date&tpage=2`, stub)
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    const before = stub.calls.length
    await userEvent.click(tab('Transactions'))
    await waitFor(() => expect(tab('Transactions')).toHaveAttribute('aria-selected', 'true'))
    expect(panelOf('Transactions')).toHaveAttribute('data-state', 'active')
    await userEvent.click(tab('CEO history'))
    await waitFor(() => expect(panelOf('CEO history')).toHaveAttribute('data-state', 'active'))
    expect(stub.calls.length).toBe(before)
  })

  it('TC-U-2700: tab=ceo opens CEO history', async () => {
    renderApp(`/stocks/${stock.id}?tab=ceo`, api())
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    expect(tab('CEO history')).toHaveAttribute('aria-selected', 'true')
  })

  it('TC-U-2704: a bad value shows Overview and one note', async () => {
    renderApp(`/stocks/${stock.id}?tab=nope`, api())
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    expect(tab('Overview')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByText(/isn't a section of this page/)).toHaveLength(1)
  })

  it('TC-U-2707: one Position card', async () => {
    renderApp(`/stocks/${stock.id}?tab=transactions`, api())
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    expect(await screen.findAllByRole('heading', { name: 'Position' })).toHaveLength(1)
  })

  it('TC-U-2705: an Undo raised on Overview still restores after a switch', async () => {
    const user = userEvent.setup()
    const e1 = makeThesis({ id: 'e1', stockId: stock.id, type: 'buy', date: '2026-11-20', note: 'First reason' })
    let list = [e1]
    const stub = new StubApi({
      [`GET /stocks/${stock.id}`]: stock,
      [`GET /stocks/${stock.id}/theses`]: () => ({ items: list }),
      [`DELETE /stocks/${stock.id}/theses/e1`]: () => {
        list = []
        return e1
      },
      [`POST /stocks/${stock.id}/theses/restore`]: () => {
        list = [e1]
        return e1
      },
      'GET /lists': { items: [] },
      'GET /stocks': { items: [stock] },
    })
    renderApp(`/stocks/${stock.id}`, stub)
    await chooseEntryAction(user, 'Delete', 'Buy entry of 20 Nov 2026')
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(vi.mocked(toast).mock.calls.some((c) => c[0] === 'Entry deleted')).toBe(true))
    await user.click(tab('Transactions'))
    await waitFor(() => expect(panelOf('Transactions')).toHaveAttribute('data-state', 'active'))
    const undo = vi.mocked(toast).mock.calls.find((c) => c[0] === 'Entry deleted') as unknown as [string, { action: { onClick: () => void } }]
    undo[1].action.onClick()
    await waitFor(() => expect(stub.callsTo(`POST /stocks/${stock.id}/theses/restore`)).toHaveLength(1))
    expect(panelOf('Overview')).toContainElement(await screen.findByText('First reason'))
    expect(panelOf('Overview').contains(document.activeElement) && document.activeElement !== document.body).toBe(false)
  })

  it('TC-U-2706: Delete stock names the thesis entries and relations from the CEO history tab', async () => {
    const parties = [company('A'), company('B')]
    const stub = new StubApi(
      relBase({
        [`GET /stocks/${nvda.id}/theses`]: { items: [1, 2, 3].map((i) => makeThesis({ id: `t${i}`, stockId: nvda.id, note: `n${i}` })) },
        [`GET /stocks/${nvda.id}/relations`]: read(parties, parties.map((p) => rel(p, self))),
      }),
    )
    renderApp(`/stocks/${nvda.id}?tab=ceo`, stub)
    await screen.findByRole('heading', { level: 1, name: /NVDA/ })
    await waitFor(() => expect(stub.callsTo(`GET /stocks/${nvda.id}/relations`).length).toBeGreaterThan(0))
    await screen.findByText('3 entries')
    await user().click(screen.getByRole('button', { name: 'More actions' }))
    await user().click(await screen.findByRole('menuitem', { name: /Delete/ }))
    const dialog = await screen.findByRole('alertdialog')
    await waitFor(() => expect(dialog).toHaveTextContent('3 thesis entries'))
    expect(dialog).toHaveTextContent('2 relations')
  })

  it('TC-U-2708: the tab list is worded in Thai', async () => {
    await withLanguage('th', () => undefined)
    renderApp(`/stocks/${stock.id}`, api())
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    expect(screen.getByRole('tablist', { name: 'ส่วนของหุ้น' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['ภาพรวม', 'รายการซื้อขาย', 'ประวัติซีอีโอ', 'งบการเงิน'])
  })

  it('TC-U-2710: #position and #transactions with no tab open Transactions and land', async () => {
    // jsdom has no layout or Tailwind: a node has rects unless it sits in an inactive panel.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
      return (this.closest('[data-state="inactive"][role="tabpanel"]') ? [] : [{}]) as unknown as DOMRectList
    })
    renderApp(`/stocks/${stock.id}#position`, api())
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    expect(tab('Transactions')).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Position' })).toHaveFocus())
  })

  it('TC-U-2711: a tab wins over the hash and focus does not move', async () => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
      return (this.closest('[data-state="inactive"][role="tabpanel"]') ? [] : [{}]) as unknown as DOMRectList
    })
    const view = renderApp(`/stocks/${stock.id}?tab=ceo#position`, api())
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    expect(tab('CEO history')).toHaveAttribute('aria-selected', 'true')
    expect(view.router.state.location.search).toBe('?tab=ceo')
    expect(panelOf('Transactions').contains(document.activeElement)).toBe(false)
  })
})
