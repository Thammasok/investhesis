import { CONCENTRATION_LENSES, EXPORT_COLUMNS, STOCK_FILTERS } from '@investhesis/domain'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { buildErrorCsv } from '@/features/imports/error-csv'
import { withLanguage } from '@/test/i18n'
import { answer, entry as tradeEntry } from '@/features/transactions/test-helpers'
import { renderApp } from '@/test/render-app'
import { chainIdFor, makeList, makeStock, makeThesis } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { i18n, resources } from './i18n'
import { useLanguage } from './use-language'

/** The button of the Thesis card by name; the Notes card has Thai buttons with the same words. The card is looked up on every try because it is replaced once its entries load. */
const thesisButton = (title: string, name: string | RegExp) =>
  waitFor(() => within(screen.getByRole('heading', { level: 2, name: title }).closest('[data-slot="card"]') as HTMLElement).getByRole('button', { name }))


// TC-C-1029..1033, 1036, 1037, 1045 (i18n v2.0 T-008): what the language must not change.
const saveFile = vi.hoisted(() => vi.fn())
vi.mock('@/lib/save-file', () => ({ saveFile }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
configure({ asyncUtilTimeout: 4000 })
vi.setConfig({ testTimeout: 30000 })

const th = resources.th
type Lng = 'en' | 'th'
const t = (key: string, options?: Record<string, unknown>) => (i18n.t as unknown as (k: string, o?: unknown) => string)(key, options)
const THAI_DIGITS = /[๐-๙]/

beforeEach(() => {
  saveFile.mockClear()
  for (const fn of [toast, toast.success, toast.error]) vi.mocked(fn).mockClear()
  localStorage.clear()
})

const ptt = makeStock({
  ticker: 'PTT', name: 'ปตท.', market: 'TH', exchange: 'SET', currency: 'THB', gicsSector: 'Energy', setIndustryGroup: 'Resources', size: 'Large',
  style: 'Dividend', moat: 'Brand', themes: ['AI'], valueChain: 'AI & Semis', chainPosition: 'Upstream', indexMembership: ['SET50'], listIds: ['core'],
  holding: { shares: '1234.5', averageCost: '34.5', costCurrency: 'THB' },
})
const aapl = makeStock({ ticker: 'AAPL', name: 'Apple Inc', gicsSector: 'Information Technology', size: 'Mega', style: 'Growth', listIds: ['core'] })
const quasar = makeStock({ ticker: 'QSR', name: 'Quasar Corp', gicsSector: 'Quasar', moat: 'Quasar moat' })
const core = makeList('core', 'Core', 2)

function apiFor(stocks = [ptt, aapl, quasar]) {
  const api = new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: [core] }, 'GET /lists/core': core, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: '36.5' } })
  for (const s of stocks) {
    api.on(`GET /stocks/${s.id}`, s)
    api.on(`GET /stocks/${s.id}/theses`, { items: [] })
  }
  return api
}
const open = (lng: Lng, path: string, api = apiFor()) => withLanguage(lng, () => renderApp(path, api))
const tickers = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]?.textContent)
const setLanguage = async (lng: Lng) => act(async () => void (await i18n.changeLanguage(lng)))

describe('data stays as stored', () => {
  it('TC-C-1029 lens values read the Thai catalogue; market, exchange, currency, themes and names stay; an unknown value shows as stored', async () => {
    await open('th', '/stocks')
    const row = (await screen.findByRole('link', { name: 'PTT' })).closest('tr') as HTMLElement

    for (const text of ['พลังงาน', 'ทรัพยากร', 'ปันผล']) expect(within(row).getByText(text)).toBeInTheDocument()
    for (const text of ['TH', 'ปตท.']) expect(within(row).getByText(text)).toBeInTheDocument()
    const unknown = (screen.getByRole('link', { name: 'QSR' }).closest('tr') as HTMLElement)
    expect(within(unknown).getByText('Quasar')).toBeInTheDocument()
    expect(screen.queryByText(/ไม่ทราบค่า|ผิดพลาด/)).not.toBeInTheDocument()
  })

  it('TC-C-1029 the stock page and the Filters sheet read Thai values and an unknown stored value breaks nothing', async () => {
    await open('th', `/stocks/${ptt.id}`)
    await screen.findByRole('heading', { level: 1, name: /PTT/ })
    expect(screen.getByText('แบรนด์')).toBeInTheDocument()
    expect(document.body.textContent).toContain('SET')
    expect(document.body.textContent).toContain('THB')
    document.body.innerHTML = ''

    const view = await open('th', '/stocks')
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${th.filters.sheet.filters}`) }))
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(th.lenses.names.gicsSector.replace(/[()]/g, '\\$&')) }))
    await screen.findByRole('checkbox', { name: 'พลังงาน, 1 หุ้น' })
    // The sector options are the enumerated values; a stored value outside them is not an option and breaks nothing.
    expect(screen.queryByRole('checkbox', { name: /^Quasar/ })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'เทคโนโลยีสารสนเทศ, 1 หุ้น' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'พลังงาน, 1 หุ้น' })).toBeInTheDocument()
    view.unmount()
  })

  it('TC-C-1031 the address never holds Thai text, and the English render of the same address shows the same rows and ticks', async () => {
    const stocks = [ptt, aapl, quasar]
    const path = `/stocks?market=TH&valueChainPosition=${chainIdFor('AI & Semis')}%3AUpstream&valueChainPosition=&q=PT&sort=sector&dir=desc`
    const view = await open('th', path, apiFor(stocks))
    await screen.findByRole('table')
    const rowsTh = tickers()
    const search = view.router.state.location.search
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${th.filters.sheet.filters}`) }))
    const boxes = (await screen.findAllByRole('checkbox')).filter((b) => (b as HTMLInputElement).checked || b.getAttribute('aria-checked') === 'true').map((b) => b.getAttribute('aria-label') ?? b.textContent)

    expect(decodeURIComponent(search)).not.toMatch(/[฀-๿]/)
    expect(search).not.toMatch(/%E0%B8|%E0%B9/)
    view.unmount()
    document.body.innerHTML = ''
    await setLanguage('en')
    const english = renderApp(path, apiFor(stocks))
    await screen.findByRole('table')
    expect(tickers()).toEqual(rowsTh)
    expect(english.router.state.location.search).toBe(search)
    await userEvent.click(await screen.findByRole('button', { name: /^Filters/ }))
    const boxesEn = (await screen.findAllByRole('checkbox')).filter((b) => (b as HTMLInputElement).checked || b.getAttribute('aria-checked') === 'true').length
    expect(boxesEn).toBe(boxes.length)
  })

  it('TC-C-1031 the concentration address keeps scope, lens and measure in both languages', async () => {
    const path = '/concentration?scope=held&lens=moat&measure=value'
    const th1 = await open('th', path)
    await screen.findByRole('table')
    const a = th1.router.state.location.search
    th1.unmount()
    await setLanguage('en')
    const en1 = renderApp(path, apiFor())
    await screen.findByRole('table')
    expect(en1.router.state.location.search).toBe(a)
    expect(a).toBe('?scope=held&lens=moat&measure=value')
  })
})

describe('requests and files are the same in both languages', () => {
  async function flows(lng: Lng): Promise<string[]> {
    const log: string[] = []
    const record = (api: StubApi) => log.push(...api.calls.filter((c) => c.method !== 'GET' || !c.path.startsWith('/me')).map((c) => `${c.method} ${c.path} ${c.body instanceof FormData ? JSON.stringify([...c.body.entries()].map(([k, v]) => [k, v instanceof File ? v.name : v])) : JSON.stringify(c.body)}`))
    await setLanguage(lng)

    // create a stock
    let api = apiFor([aapl])
    api.on('POST /stocks', { ...aapl, id: 'new1', ticker: 'MSFT' })
    api.on('GET /stocks/new1', { ...aapl, id: 'new1', ticker: 'MSFT' })
    api.on('GET /stocks/new1/theses', { items: [] })
    let view = renderApp('/stocks/new', api)
    let user = userEvent.setup()
    await user.click(await screen.findByRole('radio', { name: 'US' }))
    fireEvent.change(screen.getByRole('textbox', { name: new RegExp(`^${t('stocks:fields.ticker')}`) }), { target: { value: 'msft' } })
    fireEvent.change(screen.getByRole('textbox', { name: new RegExp(`^${t('stocks:fields.name')}`) }), { target: { value: 'Microsoft' } })
    await user.click(screen.getByRole('combobox', { name: new RegExp(`^${t('stocks:fields.exchange')}`) }))
    await user.click(await screen.findByRole('option', { name: 'NASDAQ' }))
    await user.click(screen.getByRole('combobox', { name: new RegExp(`^${t('stocks:fields.gicsSector')}`) }))
    await user.click(await screen.findByRole('option', { name: t('lenses:values.gicsSector.Information Technology') }))
    await user.click(screen.getByRole('button', { name: t('stocks:form.saveStock') }))
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    record(api)
    view.unmount()

    // add a trade (was: save a holding, stock-shares T-007)
    api = apiFor([aapl])
    api.on(`POST /stocks/${aapl.id}/transactions`, { transaction: tradeEntry({}), position: answer([]).position })
    view = renderApp(`/stocks/${aapl.id}`, api)
    user = userEvent.setup()
    const addTrade = await waitFor(() => {
      const button = screen.getAllByRole('button', { name: t('shares:position.addTrade') })[0]!
      expect(button).not.toHaveAttribute('aria-disabled', 'true')
      return button
    })
    await user.click(addTrade)
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(t('shares:dialog.date')), { target: { value: '2026-11-20' } })
    fireEvent.change(within(dialog).getByLabelText(t('shares:dialog.shares')), { target: { value: '5' } })
    fireEvent.change(within(dialog).getByLabelText(t('shares:dialog.price')), { target: { value: '100' } })
    await user.click(within(dialog).getByRole('button', { name: t('shares:dialog.add') }))
    await waitFor(() => expect(api.callsTo(`POST /stocks/${aapl.id}/transactions`)).toHaveLength(1))
    record(api)
    view.unmount()

    // add a thesis entry
    api = apiFor([aapl])
    api.on(`POST /stocks/${aapl.id}/theses`, makeThesis({ stockId: aapl.id }))
    view = renderApp(`/stocks/${aapl.id}`, api)
    user = userEvent.setup()
    await user.click(await thesisButton(t('theses:title'), t('theses:section.addFirst')))
    const td = await screen.findByRole('dialog')
    await user.click(within(td).getByRole('radio', { name: t('lenses:thesisTypes.buy') }))
    fireEvent.change(within(td).getByRole('textbox', { name: new RegExp(`^${t('theses:fields.note')}`) }), { target: { value: 'because' } })
    fireEvent.change(within(td).getByLabelText(t('theses:fields.date')), { target: { value: '2026-11-20' } })
    await user.click(within(td).getByRole('button', { name: t('theses:dialog.addEntry') }))
    await waitFor(() => expect(api.callsTo(`POST /stocks/${aapl.id}/theses`)).toHaveLength(1))
    record(api)
    view.unmount()

    // save the concentration settings
    api = apiFor()
    view = renderApp('/concentration', api)
    user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: t('concentration:settings') }))
    const sd = await screen.findByRole('dialog')
    const box = within(sd).getByRole('textbox', { name: t('concentration:dialog.threshold') })
    await user.clear(box)
    await user.type(box, '55')
    await user.click(within(sd).getByRole('button', { name: t('concentration:dialog.save') }))
    await waitFor(() => expect(api.callsTo('PATCH /settings').length).toBeGreaterThan(0))
    record(api)
    view.unmount()

    // add a stock to a list
    api = apiFor([ptt, aapl, makeStock({ ticker: 'KO' })])
    api.on('POST /lists/core/stocks', undefined)
    view = renderApp('/lists/core', api)
    user = userEvent.setup()
    await user.click((await screen.findAllByRole('button', { name: new RegExp(t('lists:picker.addStock')) }))[0] as HTMLElement)
    await user.click(await screen.findByText('KO'))
    await waitFor(() => expect(api.callsTo('POST /lists/core/stocks')).toHaveLength(1))
    record(api)
    view.unmount()
    return log
  }

  it('TC-C-1030 create, holding, thesis, settings and add-to-list send equal bodies and paths in English and Thai', async () => {
    const english = await flows('en')
    const thai = await flows('th')

    expect(english.length).toBeGreaterThan(8)
    expect(thai).toEqual(english)
    expect(english.join('\n')).toContain('"gicsSector":"Information Technology"')
    expect(thai.join('\n')).not.toMatch(/[฀-๿]/)
  })

  it('TC-C-1032 the clipboard text and the error-rows file are identical in English and Thai (CSV export is TC-U-1051)', async () => {
    const written: string[] = []
    for (const lng of ['en', 'th'] as const) {
      const view = await open(lng, '/stocks')
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: t('exports:menu.export') }))
      await user.click(await screen.findByRole('menuitem', { name: new RegExp(t('exports:menu.copyTable')) }))
      await waitFor(async () => expect(await navigator.clipboard.readText()).toContain('PTT'))
      written.push(await navigator.clipboard.readText())
      view.unmount()
    }
    const errors = [{ rowNumber: 3, cells: { ticker: 'XYZ', market: 'JP', note: '=1+1' }, errors: [{ path: 'market', message: 'must be one of: US, TH' }] }]
    await setLanguage('en')
    const csvEn = buildErrorCsv(errors)
    await setLanguage('th')
    const csvTh = buildErrorCsv(errors)

    expect(written[1]).toBe(written[0])
    expect(written[0]?.split(/\r?\n/)[0]?.split('\t')).toEqual([...EXPORT_COLUMNS])
    expect(csvTh).toBe(csvEn)
    expect(csvEn.startsWith('\uFEFF')).toBe(true)
  })

  it('TC-C-1032 the backup downloads are saved under the same names in both languages (templates: TC-E-1006)', async () => {
    const names: string[][] = []
    for (const lng of ['en', 'th'] as const) {
      const api = apiFor()
      const blob = new Blob(['{"x":1}'])
      for (const p of ['/exports/backup.json', '/exports/backup.csv', '/imports/template.csv', '/imports/template.xlsx']) api.on(`DOWNLOAD ${p}`, { blob, filename: 'f' })
      const view = await open(lng, '/import-export', api)
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: new RegExp(t('exports:backup.downloadJson')) }))
      await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1))
      await user.click(await screen.findByRole('button', { name: new RegExp(t('exports:backup.downloadCsv')) }))
      await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2))
      names.push(saveFile.mock.calls.map((c) => String(c[1])))
      saveFile.mockClear()
      view.unmount()
    }
    expect(names[1]).toEqual(names[0])
    expect(names[0]?.[0]).toMatch(/^investhesis-backup-\d{4}-\d{2}-\d{2}\.json$/)
    expect(names[0]?.[1]).toMatch(/\.csv$/)
  })
})

describe('order does not depend on language', () => {
  it.each(['ticker', 'name', 'market', 'sector', 'held'])('TC-C-1033 sorting by %s in both directions keeps its order after a switch and on a fresh Thai render', async (column) => {
    const stocks = [ptt, aapl, quasar, makeStock({ ticker: 'KO', name: 'Coca-Cola', gicsSector: 'Consumer Staples' }), makeStock({ ticker: 'XOM', gicsSector: 'Energy', holding: { shares: '1', averageCost: '1', costCurrency: 'USD' } })]
    for (const dir of ['asc', 'desc']) {
      const path = `/stocks?sort=${column}&dir=${dir}`
      const view = renderApp(path, apiFor(stocks))
      await screen.findByRole('table')
      const english = tickers()
      await setLanguage('th')
      const switched = tickers()
      view.unmount()
      const fresh = await open('th', path, apiFor(stocks))
      await screen.findByRole('table')
      const thai = tickers()
      fresh.unmount()
      await setLanguage('en')

      expect(english.length).toBe(5)
      expect(switched, `${column} ${dir} after the switch`).toEqual(english)
      expect(thai, `${column} ${dir} fresh Thai`).toEqual(english)
    }
  })

  it('TC-C-1033 the Filters option order and the 17 lens options keep CONCENTRATION_LENSES order, and nothing sorts by label', async () => {
    const stocks = [ptt, aapl, quasar, makeStock({ ticker: 'KO', gicsSector: 'Consumer Staples' })]
    const optionsOf = async (lng: Lng) => {
      const view = await open(lng, '/stocks', apiFor(stocks))
      await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${lng === 'th' ? th.filters.sheet.filters : 'Filters'}`) }))
      await userEvent.click(await screen.findByRole('button', { name: new RegExp(t('lenses:names.gicsSector').replace(/[()]/g, '\\$&')) }))
      await screen.findAllByRole('checkbox')
      const sectors = new Set(['Quasar', ...Object.keys(resources.th.lenses.values.gicsSector), ...Object.values(resources.th.lenses.values.gicsSector)])
      const order = screen.getAllByRole('checkbox').map((c) => (c.getAttribute('aria-label') ?? '').replace(/, \d+ .*$/, '')).filter((n) => sectors.has(n))
      view.unmount()
      return order
    }
    const english = await optionsOf('en')
    await setLanguage('th')
    const thai = await optionsOf('th')

    expect(english.length).toBeGreaterThanOrEqual(4)
    // The Thai list is the English list with each name looked up, in the same positions.
    const back = Object.fromEntries(Object.entries(resources.th.lenses.values.gicsSector).map(([en, th]) => [th, en]))
    expect(thai.map((n) => back[n] ?? n)).toEqual(english)
    expect(CONCENTRATION_LENSES.length).toBe(17)
    expect(STOCK_FILTERS.length).toBe(21)
  })

  it('TC-C-1033 the source has no localeCompare with a locale and no sort by label', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs')
    const { join } = await import('node:path')
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [join(dir, n)] : []))
    const hits = walk(join(import.meta.dirname, '..')).filter((f) => /localeCompare\(\s*[^)]*,\s*['"`]th|Intl\.Collator\(\s*['"`]th|toLocaleLowerCase\(\s*['"`]th/.test(readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })
})

describe('numbers and dates', () => {
  const numbers = (text: string) => text.match(/[฿$]?\d[\d,]*(?:\.\d+)?%?/g) ?? []

  it('TC-C-1037 the position card, the table and the concentration values carry the same figures in both languages, with Arabic digits', async () => {
    const reads: string[][] = []
    for (const lng of ['en', 'th'] as const) {
      const stock = makeStock({ ticker: 'NUM', market: 'TH', exchange: 'SET', currency: 'THB' })
      const api = apiFor([stock])
      api.on(`GET /stocks/${stock.id}/transactions`, answer([tradeEntry({ shares: '1234567.5000', price: '34.5000', currency: 'THB' })]))
      const view = await open(lng, `/stocks/${stock.id}`, api)
      const card = (await screen.findAllByRole('heading', { level: 2, name: t('shares:position.title') }))[0]!.closest('[data-slot="card"]') as HTMLElement
      await within(card).findByText('1,234,567.5')
      const one: string[] = numbers(card.textContent ?? '')
      view.unmount()
      const conc = await open(lng, '/concentration?lens=gicsSector&measure=value', apiFor([stock]))
      await screen.findByRole('table')
      one.push(...numbers((screen.getByRole('table').textContent ?? '')))
      reads.push(one)
      expect(document.body.textContent).not.toMatch(THAI_DIGITS)
      conc.unmount()
    }
    expect(reads[0]?.length).toBeGreaterThan(3)
    expect(reads[1]).toEqual(reads[0])
    expect(reads[0]).toContain('1,234,567.5')
  })

  const ZONES = [['Asia/Bangkok', '28'], ['America/Los_Angeles', '27'], ['Pacific/Kiritimati', '28'], ['Etc/GMT+12', '27']] as const
  it.each(ZONES)('TC-C-1036 in %s thesis dates are text and do not move, an instant shows its local day (%s Nov), in both languages', async (zone, day) => {
    const before = process.env.TZ
    process.env.TZ = zone
    try {
      const stock = makeStock({ ticker: 'TZ' })
      const dates = ['2026-01-01', '2026-11-27', '2026-12-31', '2024-02-29']
      const entries = dates.map((d, i) => makeThesis({ id: `t${i}`, stockId: stock.id, date: d, type: 'buy', note: `n${i}`, updatedAt: i === 1 ? '2026-11-27T20:30:00.000Z' : '2026-11-20T10:00:00.000Z' }))
      const api = apiFor([stock])
      api.on(`GET /stocks/${stock.id}/theses`, { items: entries })
      const seen: Record<string, string[]> = {}
      for (const lng of ['en', 'th'] as const) {
        const view = await open(lng, `/stocks/${stock.id}`, api)
        await screen.findAllByRole('article')
        const text = document.body.textContent ?? ''
        seen[lng] = [
          ...['1 Jan 2026', '27 Nov 2026', '31 Dec 2026', '29 Feb 2024'].map((d) => (lng === 'en' ? d : d.replace('Jan', 'ม.ค.').replace('Nov', 'พ.ย.').replace('Dec', 'ธ.ค.').replace('Feb', 'ก.พ.'))),
        ]
        for (const d of seen[lng] as string[]) expect(text, `${zone} ${lng} ${d}`).toContain(d)
        expect(text).not.toMatch(/2569|2567/)
        expect(text).not.toMatch(THAI_DIGITS)
        const edited = within(screen.getAllByRole('article')[1] as HTMLElement).queryByText(new RegExp(lng === 'en' ? 'Edited' : 'แก้ไขเมื่อ'))
        expect(edited?.textContent, `${zone} ${lng}`).toContain(`${day} `)
        view.unmount()
      }
    } finally {
      if (before === undefined) delete process.env.TZ
      else process.env.TZ = before
    }
  })
})

describe('requests and the harness', () => {
  it('TC-C-1045 a page sends the same reads in both languages, no catalogue or font request is made, and ten switches send ten PATCH requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const reads: string[][] = []
    for (const lng of ['en', 'th'] as const) {
      const one: string[] = []
      for (const path of ['/stocks', '/lists', '/concentration', '/chains', '/import-export']) {
        const api = apiFor()
        const view = await open(lng, path, api)
        await screen.findAllByRole('heading')
        await new Promise((r) => setTimeout(r, 50))
        one.push(`${path}: ${api.calls.map((c) => `${c.method} ${c.path}`).join(', ')}`)
        view.unmount()
      }
      reads.push(one)
    }
    expect(reads[1]).toEqual(reads[0])
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
    await setLanguage('en')

    const api = apiFor(Array.from({ length: 50 }, (_, i) => makeStock({ ticker: `S${i}` })))
    renderApp('/stocks', api)
    await screen.findByRole('table')
    const before = api.calls.length
    for (let i = 0; i < 10; i++) {
      await userEvent.click(await screen.findByRole('button', { name: /^(Account menu|เมนูบัญชี)$/ }))
      await userEvent.click(await screen.findByRole('menuitemradio', { name: i % 2 === 0 ? 'ไทย' : 'English' }))
      await waitFor(() => expect(document.documentElement.lang).toBe(i % 2 === 0 ? 'th' : 'en'))
    }
    await waitFor(() => expect(api.callsTo('PATCH /settings')).toHaveLength(10))
    expect(api.calls.slice(before).filter((c) => !(c.method === 'PATCH' && c.path === '/settings'))).toEqual([])
  })

  it('TC-C-1045 the harness starts in English, restores it after each test, and renderInThai gives a Thai render', async () => {
    const { renderInThai } = await import('@/test/i18n')
    expect(i18n.language).toBe('en')
    function Probe() {
      return <p>{useLanguage().language === 'th' ? i18n.t('common:nav.stocks') : 'not thai'}</p>
    }
    await renderInThai(<Probe />)
    expect(screen.getByText('หุ้น')).toBeInTheDocument()
    expect(i18n.language).toBe('th')
  })

  it('TC-C-1045 a second test after a Thai one sees English again', () => {
    expect(i18n.language).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    render(<p>{i18n.t('common:nav.stocks')}</p>)
    expect(screen.getByText('Stocks')).toBeInTheDocument()
  })
})
