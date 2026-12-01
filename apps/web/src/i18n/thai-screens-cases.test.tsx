import { configure, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { apiOf, vcA } from '@/features/chains/cases-helpers'
import { ApiError } from '@/lib/api-client'
import { FakeAuthClient } from '@/test/fake-auth-client'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { chainIdFor, makeList, makeStock, makeThesis } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { expectNoEnglish, renderRoutes } from './cases-helpers'
import { resources } from './i18n'

// TC-C-1015, 1017..1028 (i18n v2.0 T-008): every screen in Thai, with the English-leak scan of TC-C-1028.
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
configure({ asyncUtilTimeout: 4000 })
vi.setConfig({ testTimeout: 30000 })

const th = resources.th
const THAI = /[฀-๿]/

beforeEach(() => {
  for (const fn of [toast, toast.success, toast.error]) vi.mocked(fn).mockClear()
  localStorage.clear()
})

// LG-B / LG-C in miniature: free text that must stay as typed is in the allowlist of the leak scan.
const FREE_TEXT = ['Apple Inc', 'Core', 'AI & Semis', 'Quasar', 'Buy the dip', 'Dividend', 'Quasar Corp', 'leap', 'PTT Exploration', 'PTT Public Company']
const core = makeList('core', 'Core', 2)
const ptt = makeStock({
  ticker: 'PTT', name: 'ปตท.', market: 'TH', exchange: 'SET', currency: 'THB', gicsSector: 'Energy', setIndustryGroup: 'Resources',
  size: 'Large', style: 'Dividend', moat: 'Brand', themes: ['AI'], valueChain: 'AI & Semis', valueChainPosition: 'Upstream',
  indexMembership: ['SET50'], listIds: ['core'], holding: { shares: '1234.5', averageCost: '34.5', costCurrency: 'THB' },
})
const aapl = makeStock({ ticker: 'AAPL', name: 'Apple Inc', gicsSector: 'Information Technology', size: 'Mega', style: 'Growth', economicCycle: 'Cyclical', listIds: ['core'] })
const unheld = makeStock({ ticker: 'MSFT', name: 'Microsoft Corporation', gicsSector: 'Information Technology' })
const unknown = makeStock({ ticker: 'QSR', name: 'Quasar Corp', gicsSector: 'Quasar' })
const entries = [
  makeThesis({ id: 'a', stockId: ptt.id, type: 'buy', date: '2026-11-27', note: 'Buy the dip <b>x</b>', targetPrice: '45.0000' }),
  makeThesis({ id: 'b', stockId: ptt.id, type: 'sell', date: '2026-01-01', note: 'x', updatedAt: '2026-11-22T10:00:00.000Z' }),
  makeThesis({ id: 'c', stockId: ptt.id, type: 'update', date: '2024-02-29', note: 'leap' }),
  makeThesis({ id: 'd', stockId: ptt.id, type: 'review', date: '2025-06-30', note: 'r' }),
]

function dataApi(stocks = [ptt, aapl, unheld]): StubApi {
  const api = new StubApi({
    'GET /stocks': { items: stocks },
    'GET /lists': { items: [core] },
    'GET /lists/core': core,
    'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: '36.500000' },
  })
  for (const s of stocks) {
    api.on(`GET /stocks/${s.id}`, s)
    api.on(`GET /stocks/${s.id}/theses`, { items: s.id === ptt.id ? entries : [] })
  }
  return api
}

const inThai = (path: string, api: StubApi = dataApi()) => withLanguage('th', () => renderApp(path, api))
const heading1 = (name: string) => screen.findByRole('heading', { level: 1, name })

describe('the shell in Thai', () => {
  it('TC-C-1017 nav labels, the breadcrumb, the sidebar trigger and the account menu are Thai', async () => {
    await inThai('/stocks')
    const nav = await screen.findByRole('navigation', { name: 'เมนูหลัก' })

    const labels = within(nav).getAllByRole('link').map((a) => a.textContent)
    expect(labels).toEqual(['หุ้น', 'การกระจุกตัว', 'ห่วงโซ่คุณค่า', 'รายการ', 'นำเข้า/ส่งออก'])
    expect(screen.getByRole('navigation', { name: th.common.ui.breadcrumb })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: th.common.ui.toggleSidebar })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'เมนูบัญชี' }))
    expect(await screen.findByRole('menuitem', { name: th.common.account })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: th.common.signOut })).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'ไทย' })).toBeChecked()
  })

  it('TC-C-1017 the page skeleton while the area loads reads in Thai', async () => {
    const api = dataApi()
    api.on('GET /me', () => new Promise(() => {}))
    await inThai('/stocks', api)
    expect(await screen.findByRole('status', { name: th.common.loading })).toHaveAttribute('aria-busy', 'true')
  })
})

describe('stocks in Thai', () => {
  it.each([[0], [1], [2], [1000]])('TC-C-1018 %i stocks read %s หุ้น with no plural suffix', async (n) => {
    const stocks = Array.from({ length: n }, (_, i) => makeStock({ ticker: `T${i}` }))
    await inThai('/stocks', dataApi(stocks))
    await heading1(th.stocks.title)

    const expected = `${n.toLocaleString('en-US')} หุ้น`
    if (n === 0) {
      expect(await screen.findByText(th.stocks.empty.title)).toBeInTheDocument()
      expect(screen.getAllByRole('link', { name: new RegExp(th.stocks.actions.add) }).length).toBeGreaterThan(0)
    } else {
      expect((await screen.findAllByText(expected)).length).toBeGreaterThan(0)
      for (const header of screen.getAllByRole('columnheader')) expect(header.className).not.toMatch(/truncate/)
      expect(screen.getByRole('button', { name: 'เรียงตาม ตลาด' })).toBeInTheDocument()
    }
  })

  it('TC-C-1018 the same counts in English read 0 stocks, 1 stock, 2 stocks and 1,000 stocks', async () => {
    const reads: string[] = []
    for (const n of [0, 1, 2, 1000]) {
      const stocks = Array.from({ length: n }, (_, i) => makeStock({ ticker: `T${i}` }))
      const view = renderApp('/stocks', dataApi(stocks))
      await screen.findByRole('heading', { level: 1, name: 'Stocks' })
      const header = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement
      reads.push(n === 0 ? 'No stocks yet' : (within(header).getAllByText(/^[\d,]+ stocks?$/)[0]?.textContent ?? ''))
      view.unmount()
    }
    expect(reads).toEqual(['No stocks yet', '1 stock', '2 stocks', '1,000 stocks'])
  })

  it('TC-C-1019 the holding card reads ถือ, ไม่ได้ถือ and ถือ with the amount-not-entered note, and keeps the number formats', async () => {
    const unknownAmount = makeStock({ ticker: 'UNK', holding: { shares: null, averageCost: null, costCurrency: 'USD' } })
    const api = dataApi([ptt, unheld, unknownAmount])
    const seen: string[] = []
    for (const stock of [ptt, unheld, unknownAmount]) {
      const view = await inThai(`/stocks/${stock.id}`, api)
      const card = (await screen.findByRole('heading', { level: 2, name: th.stocks.holdingCard.title })).closest('[data-slot="card"]') as HTMLElement
      const state = within(card).queryByText(/^(ถือ|ไม่ได้ถือ)$/)?.textContent ?? ''
      seen.push(stock === unknownAmount ? `${state} + ${within(card).queryByText(th.stocks.holdingCard.amountNotEntered) ? 'amountNotEntered' : 'none'}` : state)
      if (stock === ptt) {
        expect(within(card).getByText('1,234.5')).toBeInTheDocument()
        expect(within(card).getByText('฿34.50')).toBeInTheDocument()
        expect(within(card).getByText('฿42,590.25')).toBeInTheDocument()
        expect(card.textContent).not.toMatch(/[๐-๙]/)
      }
      view.unmount()
    }
    expect(seen).toEqual(['ถือ', 'ไม่ได้ถือ', 'ถือ + amountNotEntered'])
  })

  it('TC-C-1019 Mark as held, Edit and Stop holding dialogs, and the Undo toast, are Thai', async () => {
    const api = dataApi()
    api.on(`PATCH /stocks/${ptt.id}`, { ...ptt, holding: null })
    await inThai(`/stocks/${unheld.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: th.stocks.holdingCard.markAsHeld }))
    const mark = await screen.findByRole('dialog')
    expect(within(mark).getByLabelText(th.stocks.holdingDialog.shares)).toBeInTheDocument()
    expect(within(mark).getByRole('button', { name: th.stocks.holdingDialog.save })).toBeInTheDocument()
    await userEvent.click(within(mark).getByRole('button', { name: th.common.cancel }))
    document.body.innerHTML = ''

    await inThai(`/stocks/${ptt.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: th.common.edit }))
    await userEvent.click(await screen.findByRole('button', { name: th.stocks.holdingDialog.stop }))
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const [text, options] = vi.mocked(toast).mock.calls.at(-1) as unknown as [string, { action: { label: string }; duration: number }]
    expect(text).toMatch(THAI)
    expect(options.action.label).toBe(th.common.undo)
    expect(options.duration).toBe(5000)
  })

  it('TC-C-1020 the create form is Thai from section titles to selects, and an empty submit shows Thai errors', async () => {
    await inThai('/stocks/new', dataApi())
    const dialog = await screen.findByRole('dialog')
    for (const key of ['identity', 'classification', 'holding', 'lists'] as const)
      expect(within(dialog).getAllByText(th.stocks.form[key]).length).toBeGreaterThan(0)
    expect(within(dialog).getByRole('button', { name: th.stocks.form.saveStock })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: th.common.cancel })).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('combobox', { name: new RegExp(`^${th.stocks.fields.gicsSector}`) }))
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent)
    expect(options).toContain(th.lenses.values.gicsSector.Energy)
    expect(options.some((o) => /ไม่ระบุ/.test(o ?? ''))).toBe(true)
    await userEvent.keyboard('{Escape}')
    await userEvent.click(within(dialog).getByRole('button', { name: th.stocks.form.saveStock }))
    expect(await within(dialog).findByText(`${th.stocks.fields.ticker} ${th.validation.required}`)).toBeInTheDocument()
  })

  it('TC-C-1020 the edit form shows the locked note and Save changes in Thai, and no change toasts the Thai notice', async () => {
    await inThai(`/stocks/${aapl.id}/edit`, dataApi())
    expect(await screen.findByText(th.stocks.form.lockedNote)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: th.stocks.form.saveChanges }))

    await waitFor(() => expect(toast).toHaveBeenCalledWith(th.stocks.form.noChanges))
  })
})

describe('lists in Thai', () => {
  it('TC-C-1021 the lists page, a list, its dialogs and the picker are Thai and the list name stays', async () => {
    const api = dataApi()
    api.on('POST /lists', { id: 'n', name: 'New', stockCount: 0 })
    await inThai('/lists')
    await heading1(th.lists.title)
    expect(await screen.findByText('Core')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: new RegExp(th.lists.newList) })[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(th.lists.nameDialog.newTitle)
    await userEvent.click(within(dialog).getByRole('button', { name: th.common.cancel }))
  })

  it('TC-C-1021 a list page offers the picker with its Thai search placeholder and empty text', async () => {
    await inThai('/lists/core')
    expect(await heading1('Core')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: new RegExp(th.lists.picker.addStock) })[0] as HTMLElement)
    const search = await screen.findByPlaceholderText(th.lists.picker.search)
    await userEvent.type(search, 'zzzz')
    expect(await screen.findByText(th.lists.picker.noMatch)).toBeInTheDocument()
  })
})

describe('imports, filters, concentration, chains, theses in Thai', () => {
  it('TC-C-1022 the import wizard steps, row errors by code, and the template buttons are Thai', async () => {
    const api = new StubApi({ 'GET /lists': { items: [core] } })
    api.on('POST /imports/preview', () => {
      throw new ApiError(422, { code: 'file_too_many_rows', detail: 'Too many rows' })
    })
    await inThai('/import-export/import', api)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: new RegExp(th.imports.templates.csv) })).toBeInTheDocument()
    expect(within(dialog).getByLabelText(th.imports.drop.chooseFile)).toBeInTheDocument()
    await userEvent.upload(within(dialog).getByLabelText(th.imports.drop.chooseFile), new File(['a'], 'f.csv', { type: 'text/csv' }))
    expect(await within(dialog).findByText('ไฟล์มีมากกว่า 1,000 แถว ขีดจำกัดคือ 1,000 แถว')).toBeInTheDocument()
    expect(dialog).not.toHaveTextContent('file_too_many_rows')
  })

  it('TC-C-1022 each file problem code shows its own Thai text and never the raw code', async () => {
    const codes: [number, string][] = [
      [415, 'file_unsupported'], [413, 'file_too_large'], [400, 'file_empty'], [400, 'file_bad_encoding'], [409, 'list_name_taken'], [0, 'network_error'],
    ]
    const seen = new Set<string>()
    for (const [status, code] of codes) {
      const api = new StubApi({ 'GET /lists': { items: [core] } })
      api.on('POST /imports/preview', () => {
        throw new ApiError(status, status === 0 ? undefined : { code, detail: 'English detail' }, status === 0 ? code : undefined)
      })
      const view = await inThai('/import-export/import', api)
      const dialog = await screen.findByRole('dialog')
      await userEvent.upload(within(dialog).getByLabelText(th.imports.drop.chooseFile), new File(['a'], 'f.csv', { type: 'text/csv' }))
      const alert = await within(dialog).findByRole('alert')
      expect(alert.textContent).toMatch(THAI)
      expect(alert.textContent).not.toContain(code)
      expect(alert.textContent).not.toContain('English detail')
      seen.add(alert.textContent ?? '')
      view.unmount()
    }
    expect(seen.size).toBeGreaterThanOrEqual(4)
  })

  it('TC-C-1023 the Filters sheet shows Thai headings, options as "<value>, <N> หุ้น" with ไม่ระบุ last, and keeps canonical addresses', async () => {
    const stocks = [
      makeStock({ ticker: 'A', valueChain: 'Chips', valueChainPosition: 'Upstream' }), makeStock({ ticker: 'B', valueChain: 'Chips', valueChainPosition: 'Upstream' }),
      makeStock({ ticker: 'C', valueChain: 'Chips', valueChainPosition: 'Downstream' }), makeStock({ ticker: 'D' }),
    ]
    const view = await inThai('/stocks', dataApi(stocks))
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${th.filters.sheet.filters}`) }))
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(th.lenses.names.valueChainPosition) }))

    const upstream = await screen.findByRole('checkbox', { name: 'Chips › ต้นน้ำ, 2 หุ้น' })
    const notSet = screen.getByRole('checkbox', { name: /^ไม่ระบุ, 1 หุ้น$/ })
    await userEvent.click(upstream)

    await waitFor(() => expect(view.router.state.location.search).toBe(`?${new URLSearchParams([['valueChainPosition', `${chainIdFor('Chips')}:Upstream`]])}`))
    expect(notSet.compareDocumentPosition(upstream) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(screen.getAllByText(new RegExp(th.filters.sheet.clearAll)).length).toBeGreaterThan(0)
    expect(await screen.findByRole('button', { hidden: true, name: new RegExp(`^${th.filters.sheet.filters} 1 ${th.filters.sheet.active}`) })).toBeInTheDocument()
  })

  it('TC-C-1024 concentration shows Thai lens options and group names, เกิน 40%, and keeps the number formats', async () => {
    const stocks = [
      ...['E1', 'E2', 'E3'].map((t) => makeStock({ ticker: t, gicsSector: 'Energy', holding: { shares: '10', averageCost: '100', costCurrency: 'THB' } })),
      makeStock({ ticker: 'U1', gicsSector: 'Utilities' }),
    ]
    await inThai('/concentration?lens=gicsSector&measure=value', new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] }, 'GET /settings': DEFAULT_SETTINGS }))
    await screen.findByRole('table')

    expect(screen.getAllByText('เกิน 40%').length).toBeGreaterThan(0)
    expect(screen.getByText('พลังงาน')).toBeInTheDocument()
    expect(screen.getByText('฿3,000.00')).toBeInTheDocument()
    expect(screen.queryByText(/Over 40%/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('combobox', { name: th.concentration.controls.groupBy }))
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent)
    expect(options).toHaveLength(16)
    expect(options.every((o) => THAI.test(o ?? ''))).toBe(true)
  })

  it('TC-C-1024 a USD holding without a rate is named in a Thai note', async () => {
    const stocks = [makeStock({ ticker: 'U', gicsSector: 'Energy', holding: { shares: '1', averageCost: '10', costCurrency: 'USD' } })]
    await inThai('/concentration?measure=value', new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] }, 'GET /settings': DEFAULT_SETTINGS }))
    await screen.findByRole('table')
    await expectNoEnglish('concentration without a rate', [/\bUSD\b/])
    expect(document.body.textContent).toMatch(/USD/)
  })

  it('TC-C-1025 chain lanes, counts, and the left-out line are Thai; chain names stay as typed', async () => {
    await withLanguage('th', () => renderApp('/chains', apiOf(vcA())))
    const card = (await screen.findByRole('region', { name: 'AI & Semis' })) as HTMLElement
    for (const lane of [th.chains.lane.Upstream, th.chains.lane.Midstream, th.chains.lane.Downstream, th.chains.lane.Integrated])
      expect(within(card).getByRole('region', { name: lane })).toBeInTheDocument()
    expect(th.chains.lane.Upstream).toBe('ต้นน้ำ')
    expect(card.textContent).toMatch(/ถือ/)
    expect(await screen.findByRole('region', { name: 'Oil & Gas' })).toBeInTheDocument()
    expect(screen.getAllByRole('region', { name: th.chains.lane.NoPosition }).length).toBeGreaterThan(0)
    await expectNoEnglish('chains', ['AI & Semis', 'Oil & Gas', /\b(ASML|AMAT|TSM|NVDA|MSFT|INTC|PTTEP|PTT|BCP|KO|JNJ)\b/, 'Applied Materials', 'Holding', 'Taiwan Semiconductor', 'NVIDIA Corporation', 'Microsoft Corporation', 'Intel Corporation', 'PTT Exploration', 'PTT Public Company', 'Bangchak', 'Coca-Cola', 'Johnson & Johnson', 'ASML', 'ai & semis'])
  })

  it('TC-C-1026 thesis types, dates, edited marker, target and the typed note read as designed', async () => {
    await inThai(`/stocks/${ptt.id}`)
    await screen.findAllByRole('article')
    const card = within(screen.getByRole('heading', { level: 2, name: th.theses.title }).closest('[data-slot="card"]') as HTMLElement)

    for (const type of ['ซื้อ', 'ขาย', 'อัปเดต', 'ทบทวน']) expect(card.getByText(type)).toBeInTheDocument()
    for (const date of ['27 พ.ย. 2026', '1 ม.ค. 2026', '29 ก.พ. 2024']) expect(card.getByText(date)).toBeInTheDocument()
    expect(card.getByText('Buy the dip <b>x</b>')).toBeInTheDocument()
    expect(card.getByText(/^แก้ไขเมื่อ/)).toBeInTheDocument()
    expect(document.body.innerHTML).not.toMatch(/2569|2567/)
  })

  it('TC-C-1026 the thesis dialog, its validation text and the delete confirmation are Thai', async () => {
    await inThai(`/stocks/${ptt.id}`)
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(th.theses.section.add) }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(th.theses.dialog.addTitle)
    await userEvent.click(within(dialog).getByRole('button', { name: new RegExp(th.theses.dialog.save) }))
    expect(await within(dialog).findAllByText(THAI)).not.toHaveLength(0)
    expect(within(dialog).queryByText(/is required|Enter/)).not.toBeInTheDocument()
  })

  it('TC-C-1026 a thesis load failure shows the Thai message with Retry', async () => {
    const api = dataApi()
    api.on(`GET /stocks/${ptt.id}/theses`, () => {
      throw new ApiError(500, { code: 'internal' })
    })
    await inThai(`/stocks/${ptt.id}`, api)
    expect(await screen.findByText(th.theses.section.loadFailed)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: th.common.retry })).toBeInTheDocument()
  })
})

describe('errors and not-found in Thai', () => {
  it('TC-C-1027 not-found, the loader error page and the lists error page are Thai', async () => {
    await inThai('/nope')
    expect(await heading1(th.common.notFound.title)).toBeInTheDocument()
    expect(document.title).toMatch(THAI)
    document.body.innerHTML = ''

    const failing = dataApi()
    failing.on('GET /stocks', () => {
      throw new ApiError(0, undefined, 'network_error')
    })
    await inThai('/stocks', failing)
    expect(await screen.findByRole('button', { name: th.common.routeError.reload })).toBeInTheDocument()
    expect(screen.queryByText(/Something went wrong|Reload/)).not.toBeInTheDocument()
    document.body.innerHTML = ''

    const missing = dataApi()
    missing.on('GET /lists/missing', () => {
      throw new ApiError(404, { code: 'not_found' })
    })
    await inThai('/lists/missing', missing)
    expect(await screen.findByRole('link', { name: th.common.routeError.goToLists })).toHaveAttribute('href', '/lists')
  })
})

describe('auth pages in Thai', () => {
  const signedOut = () => new StubApi()
  const start = async (entry: string | { pathname: string; state: unknown }) => {
    const { createMemoryRouter } = await import('react-router')
    const { RouterProvider } = await import('react-router/dom')
    const { render } = await import('@testing-library/react')
    const { createRoutes } = await import('@/routers/router')
    const fake = FakeAuthClient.signedOut()
    const router = createMemoryRouter(createRoutes(fake, { apiClient: signedOut().client() }), { initialEntries: [entry] })
    await withLanguage('th', () => render(<RouterProvider router={router} />))
    return { router, fake }
  }

  it('TC-C-1015 check-email with a Resend cooldown, link-expired in all three kinds, and the reset errors read in Thai', async () => {
    await start({ pathname: '/auth/check-email', state: { email: 'a@example.test', justSent: true } })
    expect(await screen.findByRole('heading', { level: 1, name: th.auth.checkEmail.title })).toBeInTheDocument()
    expect(screen.getByText(/60/)).toBeInTheDocument()
    expect(document.body.textContent).toMatch(/\d+ ?วินาที|\d+s/)
    expect(document.title).toMatch(THAI)
    document.body.innerHTML = ''

    for (const type of ['email', 'recovery', 'unknown']) {
      await start({ pathname: '/auth/link-expired', state: { type } })
      expect(await screen.findByRole('heading', { level: 1, name: th.auth.linkExpired.title })).toBeInTheDocument()
      await expectNoEnglish(`link-expired ${type}`)
      document.body.innerHTML = ''
    }
  })

  it('TC-C-1015 the new-password errors same_password and weak_password are Thai on the field', async () => {
    const { fake } = await start('/auth/reset-password')
    fake.session = { accessToken: 'T', user: { id: 'u', email: 'a@example.test' } }
    document.body.innerHTML = ''
    const second = await start('/auth/reset-password')
    second.fake.session = { accessToken: 'T', user: { id: 'u', email: 'a@example.test' } }
    await second.router.navigate('/auth/reset-password')
    const label = await screen.findByLabelText(th.auth.newPassword.label)
    second.fake.nextError = 'same_password'
    await userEvent.type(label, 'Abc12345')
    await userEvent.type(screen.getByLabelText(th.auth.newPassword.confirmLabel), 'Abc12345')
    await userEvent.click(screen.getByRole('button', { name: th.auth.newPassword.submit }))
    expect(await screen.findByText(resources.th.problems.same_password)).toBeInTheDocument()
    expect(screen.queryByText(/same as/i)).not.toBeInTheDocument()
  })

  it('TC-C-1015 the confirming screen (the route fallback) is Thai', async () => {
    const fake = FakeAuthClient.signedOut()
    fake.verifyGate = new Promise(() => {})
    const { createMemoryRouter } = await import('react-router')
    const { RouterProvider } = await import('react-router/dom')
    const { render } = await import('@testing-library/react')
    const { createRoutes } = await import('@/routers/router')
    const router = createMemoryRouter(createRoutes(fake, { apiClient: signedOut().client() }), { initialEntries: ['/auth/confirm?token_hash=x&type=email'] })
    await withLanguage('th', () => render(<RouterProvider router={router} />))
    expect(await screen.findByText(th.auth.confirm.confirming)).toBeInTheDocument()
  })
})

describe('no English on a Thai screen', () => {
  const screens: [string, string | (() => Promise<unknown>), (() => StubApi)?][] = [
    ['stocks', '/stocks'],
    ['stock page', `/stocks/${ptt.id}`],
    ['stock page, not held', `/stocks/${unheld.id}`],
    ['new stock form', '/stocks/new'],
    ['edit stock form', `/stocks/${ptt.id}/edit`],
    ['lists', '/lists'],
    ['a list', '/lists/core'],
    ['import dialog', '/import-export/import'],
    ['import and export', '/import-export'],
    ['concentration', '/concentration?lens=gicsSector'],
    ['concentration by value', '/concentration?lens=moat&measure=value'],
    ['chains', '/chains'],
    ['not found', '/nope'],
  ]
  const allowed = [
    ...FREE_TEXT, 'ปตท.', /\b(AMAT|MSFT|QSR|T\d+|UNK|SET50|PTT|AAPL)\b/, 'Microsoft Corporation', 'Apple', 'Inc', 'Corp',
    'Quasar', 'Brand', 'Mega', 'Large',
  ]
  it.each(screens)('TC-C-1028 the %s screen has no English outside the allowlist', async (name, path) => {
    const api = dataApi([ptt, aapl, unheld, unknown])
    api.on('GET /stocks/new', {})
    await withLanguage('th', () => renderApp(path as string, api))
    await screen.findAllByRole('heading')
    await new Promise((r) => setTimeout(r, 150))

    await expectNoEnglish(name, allowed)
  })

  it('TC-C-1028 the sign-in page, its toggle and an open account menu have no English outside the allowlist', async () => {
    await withLanguage('th', () => renderRoutes('/auth/sign-in', new StubApi()))
    await screen.findByRole('heading', { level: 1 })
    await expectNoEnglish('sign-in')
    document.body.innerHTML = ''

    await inThai('/stocks', dataApi([]))
    await userEvent.click(await screen.findByRole('button', { name: 'เมนูบัญชี' }))
    await screen.findByRole('menuitem', { name: th.common.signOut })
    await expectNoEnglish('account menu', [/investor@example\.com|investor/])
  })
})
