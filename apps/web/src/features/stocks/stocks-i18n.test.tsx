import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { i18n, resources } from '@/i18n/i18n'
import { serverMessageText } from '@/i18n/messages'
import { ApiError } from '@/lib/api-client'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const th = resources.th

const tickerOrder = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]?.textContent)

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})

describe('stocks in Thai', () => {
  it('TC-U-1040: the stocks page shows Thai UI text and Thai lens values, tickers as typed', async () => {
    const ptt = makeStock({
      ticker: 'PTT',
      name: 'PTT Public Company',
      market: 'TH',
      exchange: 'SET',
      currency: 'THB',
      gicsSector: 'Energy',
      setIndustryGroup: 'Resources',
      style: 'Dividend',
      moat: 'Brand',
    })
    const api = new StubApi({ 'GET /stocks': { items: [ptt] }, 'GET /lists': { items: [] } })
    await withLanguage('th', () => renderApp('/stocks', api))
    expect(await screen.findByRole('heading', { level: 1, name: 'หุ้น' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /เพิ่มหุ้น/ })).toHaveAttribute('href', '/stocks/new')
    expect(screen.getByRole('button', { name: 'เรียงตาม ภาคธุรกิจ' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'เรียงตาม ตลาด' })).toBeInTheDocument()
    const header = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement
    expect(within(header).getByText('1 หุ้น')).toBeInTheDocument()
    const row = screen.getByRole('link', { name: 'PTT' }).closest('tr') as HTMLElement
    expect(within(row).getByText('พลังงาน')).toBeInTheDocument()
    expect(within(row).getByText('ทรัพยากร')).toBeInTheDocument()
    expect(within(row).getByText('ปันผล')).toBeInTheDocument()
    expect(within(row).getByText('PTT')).toBeInTheDocument()
    expect(document.title).toBe('หุ้น · Investhesis')
    // The Thai moat label reaches the detail page.
    expect(screen.queryByText('Sort by Ticker')).not.toBeInTheDocument()
  })

  it('TC-U-1040: the stock page shows the moat in Thai', async () => {
    const ptt = makeStock({ ticker: 'PTT', gicsSector: 'Energy', moat: 'Brand' })
    const api = new StubApi({
      [`GET /stocks/${ptt.id}`]: ptt,
      [`GET /stocks/${ptt.id}/theses`]: { items: [] },
      'GET /lists': { items: [] },
    })
    await withLanguage('th', () => renderApp(`/stocks/${ptt.id}`, api))
    expect(await screen.findByText('แบรนด์')).toBeInTheDocument()
    expect(screen.getByText('พลังงาน')).toBeInTheDocument()
  })

  it('TC-U-1041: sorting by a lens is canonical and does not move on a language switch', async () => {
    const stocks = [
      makeStock({ ticker: 'U1', gicsSector: 'Utilities' }),
      makeStock({ ticker: 'E1', gicsSector: 'Energy' }),
      makeStock({ ticker: 'F1', gicsSector: 'Financials' }),
    ]
    const api = new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] } })
    renderApp('/stocks?sort=sector&dir=asc', api)
    await screen.findByRole('table')
    await waitFor(() => expect(tickerOrder()).toEqual(['E1', 'F1', 'U1']))
    await act(async () => {
      await i18n.changeLanguage('th')
    })
    expect(screen.getByText('พลังงาน')).toBeInTheDocument()
    expect(tickerOrder()).toEqual(['E1', 'F1', 'U1'])
  })

  it('TC-U-1042: client-side validation shows the Thai rule texts and sends no request', async () => {
    const api = new StubApi({ 'GET /stocks': { items: [] }, 'GET /lists': { items: [] } })
    await withLanguage('th', () => renderApp('/stocks/new', api))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('radio', { name: 'US' }))
    await user.type(screen.getByRole('textbox', { name: new RegExp(`^${th.stocks.fields.ticker}`) }), '@@')
    await user.click(screen.getByRole('button', { name: th.stocks.form.saveStock }))
    expect(await screen.findByText(`${th.stocks.fields.ticker} ${th.validation.tickerFormat}`)).toBeInTheDocument()
    expect(screen.getByText(`${th.stocks.fields.name} ${th.validation.required}`)).toBeInTheDocument()
    expect(api.callsTo('POST /stocks')).toHaveLength(0)
  })

  it('TC-U-1043: stock_exists shows the Thai message with its link, not the API detail', async () => {
    const api = new StubApi({ 'GET /stocks': { items: [] }, 'GET /lists': { items: [] } })
    api.on('POST /stocks', () => {
      throw new ApiError(409, { code: 'stock_exists', detail: 'You already saved this stock', existingStockId: 's1' })
    })
    await withLanguage('th', () => renderApp('/stocks/new', api))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('radio', { name: 'US' }))
    await user.type(screen.getByRole('textbox', { name: new RegExp(`^${th.stocks.fields.ticker}`) }), 'AAPL')
    await user.type(screen.getByRole('textbox', { name: new RegExp(`^${th.stocks.fields.name}`) }), 'Apple Inc.')
    await user.click(screen.getByRole('combobox', { name: new RegExp(`^${th.stocks.fields.exchange}`) }))
    await user.click(await screen.findByRole('option', { name: 'NASDAQ' }))
    await user.click(screen.getByRole('button', { name: th.stocks.form.saveStock }))
    const message = await screen.findByText(/ไว้แล้ว/)
    const box = message.closest('[role="alert"]') as HTMLElement
    expect(box).toHaveTextContent('บันทึก AAPL (US) ไว้แล้ว')
    expect(within(box).getByRole('link')).toHaveAttribute('href', '/stocks/s1')
    expect(screen.queryByText(/You already saved/)).not.toBeInTheDocument()
  })

  it('TC-U-1045: the holding card is Thai and keeps the number formats', async () => {
    const stock = makeStock({
      ticker: 'PTT',
      market: 'TH',
      exchange: 'SET',
      currency: 'THB',
      holding: { shares: '1250.5000', averageCost: '35.2500', costCurrency: 'THB' },
    })
    const api = new StubApi({
      [`GET /stocks/${stock.id}`]: stock,
      [`GET /stocks/${stock.id}/theses`]: { items: [] },
      'GET /lists': { items: [] },
    })
    await withLanguage('th', () => renderApp(`/stocks/${stock.id}`, api))
    const card = (await screen.findByRole('heading', { level: 2, name: th.stocks.holdingCard.title })).closest('[data-slot="card"]') as HTMLElement
    expect(within(card).getByText('1,250.5')).toBeInTheDocument()
    expect(within(card).getByText('฿35.25')).toBeInTheDocument()
    expect(within(card).getByText(th.lenses.holding.held)).toBeInTheDocument()
    expect(within(card).getByText(th.stocks.holdingCard.rows.shares)).toBeInTheDocument()
    expect(within(card).queryByText('Shares')).not.toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: th.common.edit }))
    const dialog = await screen.findByRole('dialog', { name: /PTT/ })
    expect(within(dialog).getByLabelText(th.stocks.holdingDialog.shares)).toHaveValue('1250.5')
    expect(within(dialog).getByRole('button', { name: th.stocks.holdingDialog.stop })).toBeInTheDocument()
  })

  it('TC-U-1046: the remove-from-list toast and its Undo are Thai, the list name stays', async () => {
    const stock = makeStock({ ticker: 'AAPL', listIds: ['d'] })
    const api = new StubApi({
      [`GET /stocks/${stock.id}`]: stock,
      [`GET /stocks/${stock.id}/theses`]: { items: [] },
      'GET /lists': { items: [makeList('d', 'Dividend', 1)] },
    })
    api.on('DELETE /lists/d/stocks/s-AAPL', undefined)
    await withLanguage('th', () => renderApp(`/stocks/${stock.id}`, api))
    await userEvent.click(await screen.findByRole('button', { name: 'ลบออกจาก Dividend' }))
    await waitFor(() => expect(vi.mocked(toast)).toHaveBeenCalled())
    const call = vi.mocked(toast).mock.calls[0]
    expect(call?.[0]).toBe('ลบออกจาก Dividend แล้ว')
    const action = call?.[1]?.action as { label: string } | undefined
    expect(action?.label).toBe('เลิกทำ')
  })

  it('TC-U-1047: the not-found page and the tab title follow the language', async () => {
    await withLanguage('th', () => renderApp('/nope', new StubApi({ 'GET /stocks': { items: [] }, 'GET /lists': { items: [] } })))
    expect(await screen.findByRole('heading', { level: 1, name: th.common.notFound.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: th.common.notFound.goToStocks })).toHaveAttribute('href', '/stocks')
    expect(th.common.notFound.title).toMatch(/[฀-๿]/)
  })

  it('TC-U-1047: the page chrome is Thai (navigation, breadcrumb, account menu name)', async () => {
    const api = new StubApi({ 'GET /stocks': { items: [] }, 'GET /lists': { items: [] } })
    await withLanguage('th', () => renderApp('/stocks', api))
    const nav = await screen.findByRole('navigation', { name: th.common.mainNav })
    expect(within(nav).getByRole('link', { name: 'ห่วงโซ่คุณค่า' })).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: th.common.nav.importExport })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'เมนูบัญชี' })).toBeInTheDocument()
  })

  it('TC-U-1042: an error already on screen is re-worded when the language switches', async () => {
    const api = new StubApi({ 'GET /stocks': { items: [] }, 'GET /lists': { items: [] } })
    renderApp('/stocks/new', api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Save stock' }))
    expect(await screen.findByText('Ticker is required')).toBeInTheDocument()
    await act(async () => {
      await i18n.changeLanguage('th')
    })
    expect(screen.getByText(`${th.stocks.fields.ticker} ${th.validation.required}`)).toBeInTheDocument()
    expect(screen.queryByText('Ticker is required')).not.toBeInTheDocument()
  })

  it('TC-U-1043: a message no rule matches stays as the API wrote it in English and is generic in Thai', async () => {
    expect(serverMessageText('must be positive', i18n.t)).toBe('must be positive')
    expect(serverMessageText('is required', i18n.t)).toBe('is required')
    await i18n.changeLanguage('th')
    expect(serverMessageText('must be positive', i18n.t)).toBe(th.validation.invalid)
    expect(serverMessageText('is required', i18n.t)).toBe(th.validation.required)
  })
})
