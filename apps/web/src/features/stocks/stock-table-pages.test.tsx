import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DATA_TABLE_STORAGE_KEY } from '@/components/data-table/data-table-store'
import { favoriteOverlay } from '@/features/favorites/favorite-overlay'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import type { Stock } from './types'

const saveFile = vi.hoisted(() => vi.fn())
vi.mock('@/lib/save-file', () => ({ saveFile }))

beforeEach(() => {
  favoriteOverlay.reset()
  saveFile.mockClear()
})

/** `n` US stocks T001…Tnnn (ticker order = creation order). */
const many = (n: number, over: Partial<Stock> | ((i: number) => Partial<Stock>) = {}): Stock[] =>
  Array.from({ length: n }, (_, i) => makeStock({ ticker: `T${String(i + 1).padStart(3, '0')}`, ...(typeof over === 'function' ? over(i) : over) }))

const api = (items: Stock[]) =>
  new StubApi({
    'GET /stocks': { items },
    'GET /lists': { items: [makeList('core', 'Core', items.length)] },
    'GET /lists/core': makeList('core', 'Core', items.length),
    'GET /settings': DEFAULT_SETTINGS,
  })
const reads = (stub: StubApi) => stub.calls.filter((c) => c.path !== '/me').length
const bodyRows = () => within(screen.getAllByRole('table')[0] as HTMLElement).getAllByRole('row').slice(1)
const tickerOf = (row: HTMLElement) => within(row).getAllByRole('cell')[1]?.textContent
const next = () => screen.getByRole('button', { name: 'Next page' })

describe('the stock table pages its rows (data-tables FR-010..FR-014)', () => {
  it('TC-U-2125 120 stocks show 50 a page, Next writes page=2 and sends no request', async () => {
    const stub = api(many(120))
    const { router } = renderApp('/stocks', stub)
    await screen.findByRole('table')
    expect(bodyRows()).toHaveLength(50)
    expect(screen.getByText('1–50 of 120')).toBeInTheDocument()
    const before = reads(stub)

    await userEvent.click(next())
    await waitFor(() => expect(router.state.location.search).toBe('?page=2'))
    await waitFor(() => expect(tickerOf(bodyRows()[0] as HTMLElement)).toBe('T051'))
    expect(bodyRows()).toHaveLength(50)
    expect(screen.getByText('51–100 of 120')).toBeInTheDocument()
    expect(reads(stub)).toBe(before)

    await userEvent.click(screen.getByRole('button', { name: 'First page' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })

  it('TC-U-2125 a page in the address is shown on a fresh load', async () => {
    renderApp('/stocks?page=3', api(many(120)))
    await screen.findByRole('table')
    expect(bodyRows()).toHaveLength(20)
    expect(tickerOf(bodyRows()[0] as HTMLElement)).toBe('T101')
    expect(screen.getByText('101–120 of 120')).toBeInTheDocument()
  })

  it('TC-U-2124 a sort, a search and a filter go back to page 1', async () => {
    const { router } = renderApp('/stocks?market=US&page=3', api(many(120)))
    await screen.findByRole('table')
    expect(router.state.location.search).toBe('?market=US&page=3')

    await userEvent.click(screen.getByRole('button', { name: 'Sort by Name' }))
    await waitFor(() => expect(router.state.location.search).toBe('?market=US&sort=name'))
    // The address leads the screen: wait for page 1 to be drawn, or Next is still the disabled button of page 3.
    await waitFor(() => expect(screen.getByText('Page 1 of 3')).toBeInTheDocument())

    await userEvent.click(next())
    await waitFor(() => expect(router.state.location.search).toBe('?market=US&sort=name&page=2'))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search stocks' }), 'T0')
    await waitFor(() => expect(router.state.location.search).toBe('?q=T0&market=US&sort=name'))
  })

  it('TC-U-2126 a page past the end shows the last page with a note and leaves the address alone', async () => {
    const { router } = renderApp('/stocks?page=9', api(many(120)))
    await screen.findByRole('table')
    expect(bodyRows()).toHaveLength(20)
    expect(screen.getByText('Page 9 does not exist. Showing page 3, the last.')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?page=9')
  })

  it('TC-U-2104 a bad page is page 1 with a note', async () => {
    renderApp('/stocks?page=abc', api(many(120)))
    await screen.findByRole('table')
    expect(bodyRows()).toHaveLength(50)
    expect(screen.getByText('"abc" is not a page number, so the first page is shown.')).toBeInTheDocument()
  })

  it('TC-U-2127 unstarring the only row of the last page follows the address with no note and focuses the star before it', async () => {
    const { router } = renderApp('/stocks?favorite=yes&page=2', api(many(51, { favorite: true })))
    await screen.findByRole('table')
    expect(bodyRows()).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Favorite T051' }))
    await waitFor(() => expect(router.state.location.search).toBe('?favorite=yes'))
    await waitFor(() => expect(bodyRows()).toHaveLength(50)) // the address leads the screen
    expect(screen.queryByText(/does not exist/)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Favorite T050' })).toHaveFocus())
  })

  it('TC-U-2128 export writes every matching row, not the rows of the page', async () => {
    renderApp('/stocks?page=2', api(many(120)))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Download CSV/ }))
    expect(saveFile).toHaveBeenCalledTimes(1)
    const [blob] = saveFile.mock.calls[0] as [Blob]
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(blob)
    })
    expect(text.replace(/^﻿/, '').split('\r\n').filter(Boolean)).toHaveLength(121)
  })

  it('TC-U-2110 a rows-per-page choice is remembered on the device and starts at page 1', async () => {
    const { router } = renderApp('/stocks?page=2', api(many(120)))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('combobox', { name: 'Rows per page' }))
    await userEvent.click(await screen.findByRole('option', { name: '25' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
    await waitFor(() => expect(bodyRows()).toHaveLength(25))
    expect(screen.queryByText(/does not exist/)).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY) as string).pageSize).toBe(25)
  })
})

describe('the stock table columns (data-tables FR-004, FR-008, FR-009)', () => {
  const head = (name: string) => screen.getByRole('columnheader', { name: new RegExp(name) })

  it('TC-U-2130 Star, Ticker and Name are pinned from 640 px; below it only Star and Ticker', async () => {
    renderApp('/stocks', api(many(3)))
    await screen.findByRole('table')
    expect([head('Favorite').style.insetInlineStart, head('Ticker').style.insetInlineStart, head('Name').style.insetInlineStart]).toEqual(['0px', '56px', '176px'])
    expect(head('Market').style.position).toBe('')
  })

  it('TC-U-2130 on a phone only Star and Ticker are pinned', async () => {
    vi.stubGlobal('matchMedia', mediaAt(360))
    renderApp('/stocks', api(many(3)))
    await screen.findByRole('table')
    expect(head('Ticker').style.position).toBe('sticky')
    expect(head('Name').style.position).toBe('')
  })

  it('TC-U-2129 hidden columns are per table, and hiding changes neither the address nor the request count', async () => {
    const stub = api(many(3, (i) => ({ exchange: 'NASDAQ', listIds: i === 0 ? ['core'] : [] })))
    const { router } = renderApp('/stocks?sort=exchange', stub)
    await screen.findByRole('table')
    const before = reads(stub)
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitemcheckbox').map((i) => i.textContent)).toEqual(['Name', 'Market', 'Exchange', 'Sector', 'Held', 'Size', 'Style', 'Lists'])
    await userEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Exchange' }))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('columnheader', { name: /Exchange/, hidden: true })).toBeNull())
    expect(router.state.location.search).toBe('?sort=exchange')
    expect(reads(stub)).toBe(before)
    expect(JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY) as string).hidden).toEqual({ stocks: ['exchange'] })

    // The list table keeps its own choice, and has no Lists column to hide.
    act(() => void router.navigate('/lists/core'))
    await screen.findByRole('heading', { level: 1, name: 'Core' })
    await waitFor(() => expect(screen.getAllByRole('columnheader', { name: /Exchange/ }).length).toBeGreaterThan(0))
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const listMenu = await screen.findByRole('menu')
    expect(within(listMenu).queryByRole('menuitemcheckbox', { name: 'Lists' })).toBeNull()
  })

  it('TC-U-2129 sort=lists is a sort on /stocks and an unknown sort on a list page', async () => {
    renderApp('/lists/core?sort=lists', api(many(2, { listIds: ['core'] })))
    await screen.findByRole('heading', { level: 1, name: 'Core' })
    expect(screen.getByText(/isn't a column you can sort by/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sort by Lists' })).toBeNull()
  })

  it('TC-U-2120 the new sort headers write their address and keep aria-sort', async () => {
    const { router } = renderApp('/stocks', api(many(3, (i) => ({ size: ['Micro', 'Mega', 'Mid'][i] ?? null }))))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Size' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=size'))
    await waitFor(() => expect(head('Size')).toHaveAttribute('aria-sort', 'ascending')) // the address leads the screen
    await waitFor(() => expect(bodyRows().map(tickerOf)).toEqual(['T002', 'T003', 'T001']))
    for (const column of ['Exchange', 'Style', 'Lists']) expect(screen.getByRole('button', { name: `Sort by ${column}` })).toBeInTheDocument()
  })
})
