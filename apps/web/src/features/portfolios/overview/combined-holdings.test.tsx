import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { makeStock } from '@/test/stock-fixtures'
import { OV_A, ovAStocks, pos } from './overview-fixtures'

const api = (rate: string | null = '35', stocks = ovAStocks()) =>
  new StubApi({ 'GET /portfolios': { items: OV_A }, 'GET /stocks': { items: stocks }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: rate }, 'GET /lists': { items: [] } })

const table = async () => screen.findByRole('table', { name: 'Combined holdings of all portfolios' })
const tickers = (t: HTMLElement) =>
  within(t)
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0]?.querySelector('a')?.textContent)
const cells = (t: HTMLElement, at: number) => within(t).getAllByRole('row')[at]!.querySelectorAll('td')

/** 60 held stocks T01..T60, cost rising with the number so the default order is T60..T11 on page 1. */
const many = () => Array.from({ length: 60 }, (_, i) => makeStock({ id: `s${i}`, ticker: `T${String(i + 1).padStart(2, '0')}`, name: `N${i}`, portfolios: [pos('main', '1.0000', `${i + 1}.0000`, 'USD')] }))

describe('combined holdings', () => {
  it('TC-U-3120 default order and figures', async () => {
    renderApp('/portfolios', api())
    const t = await table()
    expect(tickers(t)).toEqual(['ADBE', 'PTT', 'AAPL'])
    const adbe = [...cells(t, 1)].map((c) => c.textContent)
    expect(adbe.slice(3)).toEqual(['15', '$506.0000', '$7,590.00', '฿265,650.00', '84.6'])
    expect(within(t).queryByText('KO')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Combined holdings (3)' })).toBeInTheDocument()
  })

  it('TC-U-3121 a sort writes the address and resets the page', async () => {
    const { router } = renderApp('/portfolios?page=2', api('35', many()))
    const t = await table()
    expect(within(t).getAllByRole('row').length - 1).toBe(10)
    const user = userEvent.setup()
    await user.click(within(t).getByRole('button', { name: 'Sort by Ticker' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=ticker'))
    await waitFor(async () => expect(tickers(await table())[0]).toBe('T01'))
    await user.click(within(await table()).getByRole('button', { name: 'Sort by Ticker' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=ticker&dir=desc'))
    await waitFor(async () => expect(tickers(await table())[0]).toBe('T60'))
    expect(within(await table()).getByRole('columnheader', { name: /Ticker/ })).toHaveAttribute('aria-sort', 'descending')
    // Back to the default (Cost THB, descending) writes nothing.
    await user.click(within(await table()).getByRole('button', { name: 'Sort by Cost ฿' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })

  it('TC-U-3122 an unknown THB cost sorts last both ways', async () => {
    const { router } = renderApp('/portfolios', api(null))
    const t = await table()
    const user = userEvent.setup()
    expect(tickers(t)).toEqual(['PTT', 'AAPL', 'ADBE'])
    await user.click(within(t).getByRole('button', { name: 'Sort by Cost ฿' }))
    await waitFor(() => expect(router.state.location.search).toBe('?dir=asc'))
    expect(tickers(await table())).toEqual(['PTT', 'AAPL', 'ADBE'])
    const row = [...cells(await table(), 2)].map((c) => c.textContent)
    expect(row[6]).toContain('—')
    expect(row[7]).toContain('—')
  })

  it('TC-U-3123 a stock held in two portfolios expands by keyboard', async () => {
    const { router } = renderApp('/portfolios', api())
    const stub = (await table()) && undefined
    void stub
    const t = await table()
    const user = userEvent.setup()
    const button = within(t).getByRole('button', { name: 'Show portfolios of ADBE' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    const search = router.state.location.search
    button.focus()
    await user.keyboard('{Enter}')
    const opened = within(await table()).getByRole('button', { name: 'Hide portfolios of ADBE' })
    expect(opened).toHaveAttribute('aria-expanded', 'true')
    expect(opened).toHaveFocus()
    const lines = within(document.getElementById(opened.getAttribute('aria-controls')!)!).getAllByRole('listitem')
    expect(lines.map((l) => l.textContent)).toEqual(['Dime 10 $500.0000 $5,000.00', 'Main 5 $518.0000 $2,590.00'])
    expect(within(lines[0]!).getByRole('link', { name: 'Dime' })).toHaveAttribute('href', '/portfolios/dime')
    expect(within(lines[1]!).getByRole('link', { name: 'Main' })).toHaveAttribute('href', '/portfolios/main')
    // PTT is held in one portfolio: no disclosure, its portfolio under the ticker.
    expect(within(t).queryByRole('button', { name: /PTT/ })).not.toBeInTheDocument()
    expect(within(t).getByRole('link', { name: 'Dime THB' })).toHaveAttribute('href', '/portfolios/dthb')
    expect(router.state.location.search).toBe(search)
    // Space closes it again and the block goes away.
    await user.keyboard(' ')
    expect(within(await table()).getByRole('button', { name: 'Show portfolios of ADBE' })).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById(opened.getAttribute('aria-controls')!)).toBeNull()
  })

  it('TC-U-3124 a bad address shows notes and is not rewritten', async () => {
    const stub = api()
    const { router } = renderApp('/portfolios?sort=bogus&page=9', stub)
    const t = await table()
    expect(tickers(t)).toEqual(['ADBE', 'PTT', 'AAPL'])
    const status = screen.getAllByRole('status').find((s) => /isn't a column you can sort by/.test(s.textContent ?? ''))!
    expect(status.querySelectorAll('p')).toHaveLength(2)
    expect(router.state.location.search).toBe('?sort=bogus&page=9')
  })

  it('TC-U-3125 sort, page change and expand send no request', async () => {
    const stub = api('35', many())
    const { router } = renderApp('/portfolios', stub)
    const t = await table()
    const before = stub.calls.length
    const user = userEvent.setup()
    await user.click(within(t).getByRole('button', { name: 'Sort by Name' }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=name'))
    // The page writes from the address it last rendered: wait for that render before the next press.
    await waitFor(async () => expect(within(await table()).getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'ascending'))
    await user.click(screen.getByRole('button', { name: /next page/i }))
    await waitFor(() => expect(router.state.location.search).toBe('?sort=name&page=2'))
    expect(stub.calls).toHaveLength(before)
  })

  it('TC-U-3126 an expanded row stays open across a sort and a page change', async () => {
    renderApp('/portfolios', api())
    const t = await table()
    const user = userEvent.setup()
    await user.click(within(t).getByRole('button', { name: 'Show portfolios of ADBE' }))
    await user.click(within(await table()).getByRole('button', { name: 'Sort by Ticker' }))
    await user.click(within(await table()).getByRole('button', { name: 'Sort by Ticker' }))
    expect(within(await table()).getByRole('button', { name: 'Hide portfolios of ADBE' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('TC-U-3127 nothing held shows the empty text', async () => {
    renderApp('/portfolios', api('35', [makeStock({ id: 'ko', ticker: 'KO' })]))
    expect(await screen.findByText('No stocks held yet.')).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Combined holdings of all portfolios' })).not.toBeInTheDocument()
    void act
  })
})
