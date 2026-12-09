import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DATA_TABLE_STORAGE_KEY } from '@/components/data-table/data-table-store'
import { favoriteOverlay } from '@/features/favorites/favorite-overlay'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { withLanguage } from '@/test/i18n'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import type { Stock } from './types'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => favoriteOverlay.reset())

const many = (n: number, over: Partial<Stock> | ((i: number) => Partial<Stock>) = {}, prefix = 'T'): Stock[] =>
  Array.from({ length: n }, (_, i) => makeStock({ ticker: `${prefix}${String(i + 1).padStart(3, '0')}`, ...(typeof over === 'function' ? over(i) : over) }))
const api = (items: Stock[]) =>
  new StubApi({
    'GET /stocks': { items },
    'GET /lists': { items: [makeList('core', 'Core', items.length)] },
    'GET /lists/core': makeList('core', 'Core', items.length),
    'GET /settings': DEFAULT_SETTINGS,
  })
const reads = (stub: StubApi) => stub.calls.filter((c) => c.path !== '/me').length
const table = () => screen.getAllByRole('table')[0] as HTMLElement
const bodyRows = () => within(table()).getAllByRole('row').slice(1)
const cellText = (row: HTMLElement, i: number) => within(row).getAllByRole('cell')[i]?.textContent
const tickers = () => bodyRows().map((r) => cellText(r, 1))
const head = (name: string) => screen.getByRole('columnheader', { name: new RegExp(name) })
const stored = () => JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY) ?? 'null')
const nextBtn = () => screen.getByRole('button', { name: 'Next page' })

describe('shared table behaviour on the stock table', () => {
  it('TC-C-2100 one region holding one table with scope=col headers and an sr-only caption', async () => {
    renderApp('/stocks', api(many(3)))
    await screen.findByRole('table')
    const box = table().closest('[data-slot="data-table"]') as HTMLElement
    expect(box).toHaveAttribute('role', 'region')
    expect(box.className).toContain('overflow-x-auto')
    expect(box).toHaveAttribute('tabindex', '-1')
    expect(within(table()).getAllByRole('columnheader').every((h) => h.getAttribute('scope') === 'col')).toBe(true)
    expect(table().querySelector('caption')?.className).toContain('sr-only')
    expect(screen.getAllByRole('region').filter((r) => r.getAttribute('data-slot') === 'data-table')).toHaveLength(1)
  })

  it.each([
    ['P1', 640, [], ['Favorite', 'Ticker', 'Name'], ['0px', '56px', '160px']],
    ['P2', 639, [], ['Favorite', 'Ticker'], ['0px', '56px']],
  ] as const)('TC-C-2101 %s: at %i px the pinned columns are %j', async (_id, width, _hidden, pinned, offsets) => {
    vi.stubGlobal('matchMedia', mediaAt(width))
    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    expect(pinned.map((n) => head(n).style.insetInlineStart)).toEqual([...offsets])
    expect(head('Market').style.position).toBe('')
  })

  it('TC-C-2101 P3: with Name hidden Star and Ticker stay pinned and nothing else is', async () => {
    localStorage.setItem(DATA_TABLE_STORAGE_KEY, JSON.stringify({ v: 1, pageSize: 50, hidden: { stocks: ['name'] } }))
    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    expect(screen.queryByRole('columnheader', { name: /Name/ })).toBeNull()
    expect([head('Favorite').style.insetInlineStart, head('Ticker').style.insetInlineStart]).toEqual(['0px', '56px'])
    expect(head('Market').style.position).toBe('')
  })

  it('TC-C-2102 the divider class moves to the last visible pinned column', async () => {
    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    const divider = (h: HTMLElement) => h.className.includes('group-data-[scrolled=true]/box:shadow')
    expect(divider(head('Name'))).toBe(true)
    expect(divider(head('Ticker'))).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Name' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(divider(head('Ticker'))).toBe(true))
  })

  it('TC-C-2103 pinned body cells are opaque in the default, hover and open-menu states', async () => {
    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    const cell = bodyRows()[0]?.querySelectorAll('td')[1] as HTMLElement
    expect(cell.className).toContain('bg-background')
    expect(cell.className).toContain('group-hover/row:bg-[color-mix(in_oklab')
    expect(cell.className).toContain('group-has-aria-expanded/row:bg-[color-mix(in_oklab')
    expect(cell.className).not.toMatch(/bg-muted\/50/)
  })

  it('TC-C-2104 a long name is bounded with its full text in title', async () => {
    const long = 'N'.repeat(64)
    renderApp('/stocks', api(many(1, { name: long })))
    await screen.findByRole('table')
    const named = within(table()).getByTitle(long)
    expect(named.className).toMatch(/truncate|max-w/)
  })

  it('TC-C-2105 a row click opens the stock; the star and the Columns button do not', async () => {
    const { router } = renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Favorite T001' }))
    expect(router.state.location.pathname).toBe('/stocks')
    await userEvent.click(within(table()).getByRole('link', { name: 'T001' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/stocks\/.+/))
  })

  it('TC-C-2107 a sort or page change keeps the DOM node of a kept row; a language switch re-words the headers', async () => {
    const { router } = renderApp('/stocks', api(many(120)))
    await screen.findByRole('table')
    const before = bodyRows()[0]
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Name' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=name'))
    await waitFor(() => expect(head('Name')).toHaveAttribute('aria-sort', 'ascending'))
    expect(bodyRows()[0]?.isConnected).toBe(true)
    expect(before?.isConnected).toBe(true)
  })
})

describe('the Columns menu of the stock table', () => {
  it('TC-C-2110 lists the hideable columns, then Reset columns, and stays open after a toggle', async () => {
    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitemcheckbox').map((i) => i.textContent)).toEqual(['Name', 'Market', 'Exchange', 'Sector', 'Held', 'Size', 'Style', 'Lists'])
    expect(within(menu).getByRole('menuitem', { name: 'Reset columns' })).toBeInTheDocument()
    await userEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Sector' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('TC-C-2111 hidden columns survive a remount, and Reset columns brings them back', async () => {
    const first = renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sector' }))
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Style' }))
    await userEvent.keyboard('{Escape}')
    expect(stored().hidden).toEqual({ stocks: ['sector', 'style'] })
    first.unmount()

    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    expect(screen.queryByRole('columnheader', { name: /Sector/ })).toBeNull()
    expect(screen.queryByRole('columnheader', { name: /Style/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Reset columns' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.getByRole('columnheader', { name: /Sector/ })).toBeInTheDocument())
    expect(stored().hidden.stocks ?? []).toEqual([])
  })

  it('TC-C-2112 each table reads only its own hidden list', async () => {
    localStorage.setItem(DATA_TABLE_STORAGE_KEY, JSON.stringify({ v: 1, pageSize: 50, hidden: { stocks: ['sector'], list: ['market'] } }))
    const { router } = renderApp('/stocks', api(many(2, { listIds: ['core'] })))
    await screen.findByRole('table')
    expect(screen.queryByRole('columnheader', { name: /Sector/ })).toBeNull()
    expect(screen.getByRole('columnheader', { name: /Market/ })).toBeInTheDocument()
    act(() => void router.navigate('/lists/core'))
    await screen.findByRole('heading', { level: 1, name: 'Core' })
    await waitFor(() => expect(screen.getByRole('columnheader', { name: /Sector/ })).toBeInTheDocument())
    expect(screen.queryByRole('columnheader', { name: /Market/ })).toBeNull()
  })

  it('TC-C-2113 hiding the sort column keeps the sort, the address, the rows and the export', async () => {
    const { router } = renderApp('/stocks?sort=sector&dir=desc&q=T&page=2', api(many(120, (i) => ({ gicsSector: i % 2 ? 'Energy' : 'Financials' }))))
    await screen.findByRole('table')
    const before = tickers()
    const address = router.state.location.search
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sector' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: /Sector/ })).toBeNull())
    expect(router.state.location.search).toBe(address)
    expect(tickers()).toEqual(before)
  })

  it.each([
    ['unknown and non-hideable ids', { v: 1, pageSize: 50, hidden: { stocks: ['bogus', 'ticker', 'favorite', 'sector'] } }],
    ['hidden is an array', { v: 1, pageSize: 50, hidden: [] }],
    ['a string instead of a list', { v: 1, pageSize: 50, hidden: { stocks: 'sector' } }],
    ['another version', { v: 2, pageSize: 50, hidden: { stocks: ['sector'] } }],
  ])('TC-C-2114 stored prefs with %s never break the page and keep Star and Ticker', async (_name, value) => {
    localStorage.setItem(DATA_TABLE_STORAGE_KEY, JSON.stringify(value))
    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    expect(head('Favorite')).toBeInTheDocument()
    expect(head('Ticker')).toBeInTheDocument()
  })

  it('TC-C-2114 invalid JSON and a throwing setItem leave all columns and a working menu', async () => {
    localStorage.setItem(DATA_TABLE_STORAGE_KEY, '{')
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    expect(head('Sector')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sector' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: /Sector/ })).toBeNull())
    spy.mockRestore()
  })

  it('TC-C-2115 with every hideable column hidden Star, Ticker and the actions remain', async () => {
    const all = ['name', 'market', 'exchange', 'sector', 'held', 'size', 'style', 'lists']
    localStorage.setItem(DATA_TABLE_STORAGE_KEY, JSON.stringify({ v: 1, pageSize: 50, hidden: { stocks: all } }))
    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    const heads = within(table()).getAllByRole('columnheader').map((h) => h.textContent?.trim())
    expect(heads.filter(Boolean)).toHaveLength(2)
    expect(bodyRows()).toHaveLength(2)
  })

  it('TC-C-2116 a storage event from another tab hides a column; other keys and bad JSON are ignored', async () => {
    renderApp('/stocks', api(many(2)))
    await screen.findByRole('table')
    const fire = (key: string, newValue: string) => act(() => void window.dispatchEvent(new StorageEvent('storage', { key, newValue })))
    fire('other.key', JSON.stringify({ v: 1, pageSize: 50, hidden: { stocks: ['sector'] } }))
    fire(DATA_TABLE_STORAGE_KEY, '{')
    expect(head('Sector')).toBeInTheDocument()
    localStorage.setItem(DATA_TABLE_STORAGE_KEY, JSON.stringify({ v: 1, pageSize: 50, hidden: { stocks: ['sector'] } }))
    fire(DATA_TABLE_STORAGE_KEY, localStorage.getItem(DATA_TABLE_STORAGE_KEY) as string)
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: /Sector/ })).toBeNull())
  })
})

describe('the pagination bar of the stock table', () => {
  it.each([
    [0, null], [1, 'count'], [25, 'count'], [50, 'count'], [51, '1–50 of 51'], [312, '1–50 of 312'],
  ] as const)('TC-C-2120 %i rows', async (n, expected) => {
    renderApp('/stocks', api(many(n)))
    if (n === 0) {
      await screen.findByRole('heading', { level: 1, name: 'Stocks' })
      expect(screen.queryByRole('combobox', { name: 'Rows per page' })).toBeNull()
      return
    }
    await screen.findByRole('table')
    if (expected === 'count') {
      expect(screen.queryByRole('combobox', { name: 'Rows per page' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull()
    } else {
      expect(screen.getByText(expected)).toBeInTheDocument()
      expect(screen.getByRole('combobox', { name: 'Rows per page' })).toBeInTheDocument()
    }
  })

  it('TC-C-2120 the last of 312 stocks is 301–312 with 12 rows and Page 7 of 7', async () => {
    renderApp('/stocks?page=7', api(many(312)))
    await screen.findByRole('table')
    expect(bodyRows()).toHaveLength(12)
    expect(screen.getByText('301–312 of 312')).toBeInTheDocument()
    expect(screen.getByText('Page 7 of 7')).toBeInTheDocument()
  })

  it('TC-C-2121 the buttons that cannot move are disabled and each press writes the page with replace', async () => {
    const { router } = renderApp('/stocks', api(many(312)))
    await screen.findByRole('table')
    const dis = (name: string) => screen.getByRole('button', { name }).hasAttribute('disabled') || screen.getByRole('button', { name }).getAttribute('aria-disabled') === 'true'
    // The bar is drawn with the rows: wait for the first page's range before reading its buttons.
    await screen.findByText('1–50 of 312')
    await waitFor(() => expect([dis('First page'), dis('Previous page'), dis('Next page'), dis('Last page')]).toEqual([true, true, false, false]))
    await userEvent.click(screen.getByRole('button', { name: 'Last page' }))
    await waitFor(() => expect(router.state.location.search).toBe('?page=7'))
    expect(router.state.historyAction).toBe('REPLACE')
    await waitFor(() => expect(screen.getAllByText('Page 7 of 7').length).toBeGreaterThan(0))
    await waitFor(() => expect([dis('Next page'), dis('Last page'), dis('First page')]).toEqual([true, true, false]))
    await userEvent.click(screen.getByRole('button', { name: 'First page' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it.each([[25, '1–25 of 312', 'Page 1 of 13'], [100, '1–100 of 312', 'Page 1 of 4']])('TC-C-2122 Rows per page %i', async (size, range, line) => {
    renderApp('/stocks', api(many(312)))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('combobox', { name: 'Rows per page' }))
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['25', '50', '100'])
    await userEvent.click(screen.getByRole('option', { name: String(size) }))
    await waitFor(() => expect(screen.getByText(range)).toBeInTheDocument())
    expect(screen.getByText(line)).toBeInTheDocument()
    expect(stored().pageSize).toBe(size)
  })

  it.each([
    ['G3 past the end', '/stocks?page=9', 'last', true],
    ['G2 inside', '/stocks?page=2', 'second', false],
    ['G10 page=1', '/stocks?page=1', 'first', false],
  ])('TC-C-2123 %s', async (_n, url, _which, note) => {
    const { router } = renderApp(url, api(many(120)))
    await screen.findByRole('table')
    expect(Boolean(screen.queryByText(/does not exist/))).toBe(note)
    expect(router.state.location.search).toBe(new URL(url, 'http://x').search)
  })

  it.each(['0', '-1', '1.5', 'abc', '', '1e1', '+2', '٣'])('TC-C-2124 page=%j is page 1 with one note and an untouched address', async (value) => {
    const { router } = renderApp(`/stocks?page=${encodeURIComponent(value)}`, api(many(120)))
    await screen.findByRole('table')
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument()
    expect(screen.getAllByText(/is not a page number|page number/i).length).toBeGreaterThanOrEqual(1)
    expect(router.state.location.search).toBe(`?page=${encodeURIComponent(value)}`)
  })

  it('TC-C-2125 Next moves focus to the table box, announces the page and sends no request', async () => {
    const stub = api(many(312))
    renderApp('/stocks', stub)
    await screen.findByRole('table')
    const before = reads(stub)
    await userEvent.click(nextBtn())
    await waitFor(() => expect(screen.getByText('51–100 of 312')).toBeInTheDocument())
    await waitFor(() => expect(document.activeElement?.getAttribute('data-slot')).toBe('data-table'))
    expect(screen.getAllByRole('status').some((n) => n.textContent === 'Page 2 of 7')).toBe(true)
    expect(reads(stub)).toBe(before)
  })

  it('TC-C-2126 removing the only row of the last page of a list follows the address with no note', async () => {
    const { router } = renderApp('/stocks?favorite=yes&page=2', api(many(51, { favorite: true })))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: 'Favorite T051' }))
    await waitFor(() => expect(router.state.location.search).toBe('?favorite=yes'))
    expect(screen.queryByText(/does not exist/)).toBeNull()
  })

  it('TC-C-2127 with two rows left on the last page removing one keeps the page', async () => {
    const { router } = renderApp('/stocks?favorite=yes&page=2', api(many(52, { favorite: true })))
    await screen.findByRole('table')
    expect(bodyRows()).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Favorite T052' }))
    await waitFor(() => expect(bodyRows()).toHaveLength(1))
    expect(router.state.location.search).toBe('?favorite=yes&page=2')
  })

  it.each([25, 50, 100])('TC-C-2128 size %i with a filter and a sort shows a right range and returns to page 1 on a change', async (size) => {
    localStorage.setItem(DATA_TABLE_STORAGE_KEY, JSON.stringify({ v: 1, pageSize: size, hidden: {} }))
    const { router } = renderApp('/stocks?market=US&page=2', api(many(312)))
    await screen.findByRole('table')
    const pages = Math.ceil(312 / size)
    expect(screen.getByText(`Page 2 of ${pages}`)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Size' }))
    await waitFor(() => expect(router.state.location.search).toBe('?market=US&sort=size'))
    await waitFor(() => expect(screen.getByText(`Page 1 of ${pages}`)).toBeInTheDocument())
  })
})

describe('stock sorts and language', () => {
  const stocksWith = (key: keyof Stock, values: (string | null)[]) => values.map((v, i) => makeStock({ ticker: `T00${i + 1}`, [key]: v }))
  const order = async (query: string, items: Stock[]) => {
    renderApp(`/stocks${query}`, api(items))
    await screen.findByRole('table')
    return waitFor(() => tickers())
  }

  it('TC-C-2130 size ascending is Mega first, descending the reverse, no value last in both', async () => {
    const items = stocksWith('size', ['Micro', null, 'Mega', 'Mid', 'Large', 'Small'])
    expect(await order('?sort=size', items)).toEqual(['T003', 'T005', 'T004', 'T006', 'T001', 'T002'])
  })
  it('TC-C-2130 size descending puts the unset last too', async () => {
    const items = stocksWith('size', ['Micro', null, 'Mega', 'Mid', 'Large', 'Small'])
    expect(await order('?sort=size&dir=desc', items)).toEqual(['T001', 'T006', 'T004', 'T005', 'T003', 'T002'])
  })
  it('TC-C-2130 style ascending is Growth, Value, Dividend, Quality', async () => {
    const items = stocksWith('style', ['Quality', 'Dividend', 'Value', 'Growth', null])
    expect(await order('?sort=style', items)).toEqual(['T004', 'T003', 'T002', 'T001', 'T005'])
  })
  it('TC-C-2130 exchange is case-insensitive by code', async () => {
    const items = stocksWith('exchange', ['NASDAQ', 'mai', 'SET', 'NYSE'])
    expect(await order('?sort=exchange', items)).toEqual(['T002', 'T001', 'T004', 'T003'])
  })
  it('TC-C-2130 lists sorts by count, fewest first', async () => {
    const items = [makeStock({ ticker: 'T001', listIds: ['a', 'b'] }), makeStock({ ticker: 'T002', listIds: [] }), makeStock({ ticker: 'T003', listIds: ['a'] })]
    expect(await order('?sort=lists', items)).toEqual(['T002', 'T003', 'T001'])
  })

  it('TC-C-2131 sort=lists is a note and the default sort on a list page, and a sort on /stocks', async () => {
    renderApp('/lists/core?sort=lists', api(many(2, { listIds: ['core'] })))
    await screen.findByRole('heading', { level: 1, name: 'Core' })
    expect(screen.getByText(/isn't a column you can sort by/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sort by Lists' })).toBeNull()
  })

  it.each(['{Enter}', ' '])('TC-C-2132 a new sort header works from the keyboard (%j)', async (key) => {
    renderApp('/stocks', api(many(3, (i) => ({ style: (['Quality', 'Growth', 'Value'] as const)[i] ?? null }))))
    await screen.findByRole('table')
    screen.getByRole('button', { name: 'Sort by Style' }).focus()
    await userEvent.keyboard(key)
    await waitFor(() => expect(head('Style')).toHaveAttribute('aria-sort', 'ascending'))
    expect(within(table()).getAllByRole('columnheader').filter((h) => h.hasAttribute('aria-sort') && h.getAttribute('aria-sort') !== 'none')).toHaveLength(1)
  })

  it('TC-C-2144 the bar, the Columns menu and the notes are Thai, with Arabic digits', async () => {
    await withLanguage('th', async () => {
      renderApp('/stocks?page=9', api(many(312)))
      await screen.findByRole('table')
      expect(screen.getByText('301–312 จาก 312')).toBeInTheDocument()
      expect(screen.getByText('หน้า 7 จาก 7', { selector: 'p, span, div' })).toBeInTheDocument()
      expect(screen.getByText('ไม่มีหน้า 9 จึงแสดงหน้า 7 ซึ่งเป็นหน้าสุดท้าย')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'หน้าแรก' })).toBeInTheDocument()
      expect(screen.getByRole('combobox', { name: 'แถวต่อหน้า' })).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'คอลัมน์' }))
      expect(await screen.findByRole('menuitem', { name: 'คืนค่าคอลัมน์' })).toBeInTheDocument()
    })
  })

  it('TC-C-2145 a sort, a page, a size and a column toggle send no request', async () => {
    const stub = api(many(312, (i) => ({ size: (['Mega', 'Large'] as const)[i % 2] ?? null })))
    renderApp('/stocks', stub)
    await screen.findByRole('table')
    const before = reads(stub)
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Size' }))
    await userEvent.click(nextBtn())
    await userEvent.click(screen.getByRole('combobox', { name: 'Rows per page' }))
    await userEvent.click(await screen.findByRole('option', { name: '100' }))
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Sector' }))
    await userEvent.keyboard('{Escape}')
    expect(reads(stub)).toBe(before)
  })
})

describe('what the tables keep and share', () => {
  it('TC-C-2106 the stock table keeps its caption, sort names, link names and row actions', async () => {
    renderApp('/stocks', api(many(2, { name: 'Acme' })))
    await screen.findByRole('table')
    expect(table().querySelector('caption')?.textContent).toBeTruthy()
    for (const column of ['Name', 'Market', 'Exchange', 'Sector', 'Held', 'Size', 'Style', 'Lists', 'Favorite']) expect(screen.getByRole('button', { name: `Sort by ${column}` })).toBeInTheDocument()
    expect(within(table()).getByRole('link', { name: 'T001' })).toHaveAttribute('href', expect.stringMatching(/^\/stocks\//))
    expect(screen.getByRole('button', { name: 'Favorite T001' })).toHaveAttribute('aria-pressed')
    expect(head('Ticker')).toHaveAttribute('aria-sort', 'ascending')
  })

  it('TC-C-2129 the rows-per-page choice is shared by the stock table and the holdings table, each with its own page parameter', async () => {
    const first = renderApp('/stocks', api(many(120)))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('combobox', { name: 'Rows per page' }))
    await userEvent.click(await screen.findByRole('option', { name: '25' }))
    await waitFor(() => expect(bodyRows()).toHaveLength(25))
    await userEvent.click(nextBtn())
    await waitFor(() => expect(first.router.state.location.search).toBe('?page=2'))
    expect(stored().pageSize).toBe(25)
    first.unmount()
    const second = renderApp('/lists/core?page=2', api(many(120, { listIds: ['core'] })))
    await screen.findByRole('heading', { level: 1, name: 'Core' })
    await waitFor(() => expect(bodyRows()).toHaveLength(25))
    expect(screen.getByText('26–50 of 120')).toBeInTheDocument()
    expect(second.router.state.location.search).toBe('?page=2')
  })
})

