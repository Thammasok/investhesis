import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { DATA_TABLE_STORAGE_KEY } from '@/components/data-table/data-table-store'
import { i18n } from '@/i18n/i18n'
import { renderApp } from '@/test/render-app'
import { holdingsTable as table, ovApi, ovAStocks, ovF, ovFPortfolio, OV_A, portfolio, pos, rowsOf, thbPortfolio, thbStock, tickers, usStock } from './overview-case-helpers'

// portfolio-overview T-005: TC-C-3157..3165 and TC-C-3167 (the combined holdings table).
const many = (n: number, rate: string | null = null) => ovApi([ovFPortfolio(n)], ovF(n), rate)
const sortAria = (t: HTMLElement) => within(t).getAllByRole('columnheader').filter((h) => h.hasAttribute('aria-sort') && h.getAttribute('aria-sort') !== 'none').map((h) => [h.textContent, h.getAttribute('aria-sort')])
const stopsOf = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim() ?? ''

describe('TC-U-3111 the loader reads three routes once', () => {
  it('TC-U-3111 a sort click and a page click in Combined holdings send nothing after the three reads', async () => {
    const stub = many(51)
    renderApp('/portfolios', stub)
    const t = await table()
    const reads = (r: string) => stub.callsTo(r).length
    expect([reads('GET /portfolios'), reads('GET /stocks')]).toEqual([1, 1])
    const before = stub.calls.length
    await userEvent.click(within(t).getByRole('button', { name: 'Sort by Ticker' }))
    await waitFor(async () => expect(sortAria(await table())).toEqual([['Ticker', 'ascending']]))
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(async () => expect(tickers(await table())).toHaveLength(1))
    expect(stub.calls).toHaveLength(before)
  })
})

describe('TC-C-3157 the Columns menu', () => {
  it('TC-C-3157 Ticker has no checkbox; hidden columns persist for "overview" only; an open row still spans the visible columns', async () => {
    const first = renderApp('/portfolios', ovApi())
    await table()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    const items = await screen.findAllByRole('menuitemcheckbox')
    expect(items.map((i) => i.textContent)).toEqual(['Name', 'Market', 'Shares', 'Avg cost', 'Cost', 'Cost ฿', 'Weight %'])
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Name' }))
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Cost ฿' }))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    const headers = async () => within(await table()).getAllByRole('columnheader').map((h) => h.textContent)
    expect(await headers()).toEqual(expect.not.arrayContaining(['Name', 'Cost ฿']))
    expect(await headers()).toContain('Ticker')
    const stored = JSON.parse(localStorage.getItem(DATA_TABLE_STORAGE_KEY)!)
    expect(stored.hidden.overview).toEqual(expect.arrayContaining(['name', 'costThb']))
    expect(Object.keys(stored.hidden)).toEqual(['overview'])
    // The sub-row of an open row is as wide as the visible columns.
    await user.click(within(await table()).getByRole('button', { name: 'Show portfolios of ADBE' }))
    const sub = within(await table()).getAllByRole('cell').find((c) => c.hasAttribute('colspan'))!
    expect(Number(sub.getAttribute('colspan'))).toBe((await headers()).length)
    // A reload keeps the choice.
    first.unmount()
    renderApp('/portfolios', ovApi())
    expect(await headers()).toEqual(expect.not.arrayContaining(['Name', 'Cost ฿']))
  })
})

describe('TC-C-3158 pages', () => {
  it('TC-C-3158 F0: no stocks held shows the empty text and no pager', async () => {
    renderApp('/portfolios', ovApi([thbPortfolio('p1', 'Main', null, '100.0000')], [], null))
    expect(await screen.findByText('No stocks held yet.')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: /Pages of/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Combined holdings (0)' })).toBeInTheDocument()
  })

  it.each([[1, '1 held stock'], [50, '50 held stocks']])('TC-C-3158 F%i: everything on one page shows only the count "%s" (as built), no pager', async (n, label) => {
    renderApp('/portfolios', many(n))
    const t = await table()
    expect(tickers(t)).toHaveLength(n)
    expect(screen.queryByRole('navigation', { name: /Pages of/ })).not.toBeInTheDocument()
    expect(within(t.closest('[data-slot="card"]') as HTMLElement).getByText(label)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: `Combined holdings (${n})` })).toBeInTheDocument()
  })

  it('TC-C-3158 F51: 1–50 of 51, then Next shows 51–51 of 51 with one row and Next disabled', async () => {
    renderApp('/portfolios', many(51))
    const t = await table()
    const nav = screen.getByRole('navigation', { name: 'Pages of Combined holdings of all portfolios' })
    expect(within(nav).getByText('1–50 of 51')).toBeInTheDocument()
    expect(tickers(t)).toHaveLength(50)
    await userEvent.click(within(nav).getByRole('button', { name: 'Next page' }))
    await waitFor(async () => expect(tickers(await table())).toEqual(['S001']))
    expect(within(nav).getByText('51–51 of 51')).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: 'Next page' })).toBeDisabled()
  })

  it('TC-C-3158 F500: ten pages; the last is 451–500 of 500; ?page=11 shows page 10 with the note and is not rewritten', async () => {
    const { router, unmount } = renderApp('/portfolios', many(500))
    const nav = await screen.findByRole('navigation', { name: /Pages of/ })
    expect(within(nav).getByText('Page 1 of 10')).toBeInTheDocument()
    await userEvent.click(within(nav).getByRole('button', { name: 'Last page' }))
    expect(await within(nav).findByText('451–500 of 500')).toBeInTheDocument()
    expect(within(nav).getByRole('button', { name: 'Next page' })).toBeDisabled()
    expect(screen.getByRole('heading', { level: 3, name: 'Combined holdings (500)' })).toBeInTheDocument()
    unmount()
    const past = renderApp('/portfolios?page=11', many(500))
    const nav2 = await screen.findByRole('navigation', { name: /Pages of/ })
    expect(within(nav2).getByText('451–500 of 500')).toBeInTheDocument()
    expect(screen.getByText('Page 11 does not exist. Showing page 10, the last.')).toBeInTheDocument()
    expect(past.router.state.location.search).toBe('?page=11')
    void router
  })
})

describe('TC-C-3159 every header sorts the whole set', () => {
  // 60 THB stocks with shares 1..7 and costs that repeat, so ties fall to the ticker.
  const stocks = Array.from({ length: 60 }, (_, i) => {
    const ticker = `T${String(i + 1).padStart(2, '0')}`
    return thbStock(ticker, [['p1', `${(i % 7) + 1}.0000`, `${10 * ((i % 5) + 1)}.0000`]], { name: `N${String((i * 7) % 60).padStart(2, '0')}` })
  })
  const rows = stocks.map((s) => ({ ticker: s.ticker, name: s.name, shares: Number(s.portfolios[0]!.shares), avg: Number(s.portfolios[0]!.averageCost), cost: Number(s.portfolios[0]!.shares) * Number(s.portfolios[0]!.averageCost) }))
  const expected = (key: 'ticker' | 'name' | 'shares' | 'avg' | 'cost', dir: 1 | -1) =>
    [...rows].sort((a, b) => dir * (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) || (a.ticker < b.ticker ? -1 : 1)).map((r) => r.ticker)

  it.each([
    ['Ticker', 'ticker', 1],
    ['Name', 'name', 1],
    ['Shares', 'shares', -1],
    ['Avg cost', 'avg', -1],
    ['Cost', 'cost', -1],
    ['Cost ฿', 'cost', -1],
    ['Weight %', 'cost', -1],
  ] as const)('TC-C-3159 %s starts %s and the second click flips; ties break by ticker; page 2 continues page 1', async (header, key, first) => {
    renderApp('/portfolios', ovApi([thbPortfolio('p1', 'Main', '1.00', '0.0000', { heldStocks: 60 })], stocks, null))
    const user = userEvent.setup()
    const t0 = await table()
    // The default (Cost ฿ descending) is already sorted by cost: a click on that header flips it.
    const read = async (both = true) => {
      const t = await table()
      const page1 = tickers(t)
      if (!both) return page1
      await user.click(screen.getByRole('button', { name: 'Next page' }))
      await waitFor(async () => expect(tickers(await table())).not.toEqual(page1))
      const page2 = tickers(await table())
      await user.click(screen.getByRole('button', { name: 'Previous page' }))
      await waitFor(async () => expect(tickers(await table())).toEqual(page1))
      return [...page1, ...page2]
    }
    const want = expected(key, first)
    const clickHeader = async () => user.click(within(await table()).getByRole('button', { name: `Sort by ${header}` }))
    const isDefault = header === 'Cost ฿'
    if (!isDefault) {
      await clickHeader()
      await waitFor(async () => expect(sortAria(await table())).toEqual([[expect.stringContaining(header), first === 1 ? 'ascending' : 'descending']]))
      // Cost and Cost ฿ and Weight tie on equal costs: only the first of them is fully determined by the ticker rule.
      expect(await read()).toEqual(want)
    } else {
      expect(await read()).toEqual(want)
    }
    await clickHeader()
    await waitFor(async () => expect(sortAria(await table())).toEqual([[expect.stringContaining(header), first === 1 ? 'descending' : 'ascending']]))
    const flipped = expected(key, (first * -1) as 1 | -1)
    expect(await read(false)).toEqual(flipped.slice(0, 50))
    void t0
  }, 20_000)

  it('TC-C-3159 Market and the own-currency columns sort THB and USD rows as two groups (R-5, as built: descending puts THB first)', async () => {
    const mixed = [usStock('AAA', [['p1', '1.0000', '500.0000']]), thbStock('BBB', [['p1', '1.0000', '20.0000']]), usStock('CCC', [['p1', '1.0000', '5.0000']]), thbStock('DDD', [['p1', '1.0000', '900.0000']])]
    renderApp('/portfolios', ovApi([thbPortfolio('p1', 'Main', '1.00', '0.0000', { heldStocks: 4 })], mixed, '35'))
    const user = userEvent.setup()
    await table()
    await user.click(within(await table()).getByRole('button', { name: 'Sort by Market' }))
    await waitFor(async () => expect(tickers(await table())).toEqual(['BBB', 'DDD', 'AAA', 'CCC']))
    await user.click(within(await table()).getByRole('button', { name: 'Sort by Avg cost' }))
    await waitFor(async () => expect(tickers(await table())).toEqual(['DDD', 'BBB', 'AAA', 'CCC']))
  })
})

describe('TC-C-3160 a bad address', () => {
  const NOTE_SORT = /isn't a column you can sort by/
  const NOTE_DIR = /isn't a sort direction/
  const NOTE_PAGE = /is not a page number/
  const cases: [string, RegExp | null, 'S051' | 'S001'][] = [
    ['?sort=bogus', NOTE_SORT, 'S051'],
    ['?sort=', NOTE_SORT, 'S051'],
    ['?sort=Ticker', NOTE_SORT, 'S051'],
    ['?dir=up', NOTE_DIR, 'S051'],
    ['?sort=ticker&dir=', NOTE_DIR, 'S001'],
    ['?page=0', NOTE_PAGE, 'S051'],
    ['?page=-1', NOTE_PAGE, 'S051'],
    ['?page=abc', NOTE_PAGE, 'S051'],
    ['?page=2.5', NOTE_PAGE, 'S051'],
    ['?page=1e2', NOTE_PAGE, 'S051'],
    ['?page=', NOTE_PAGE, 'S051'],
    ['?page=3', /Page 3 does not exist\. Showing page 2, the last\./, 'S001'],
    ['?page=2&foo=1', null, 'S001'],
  ]
  it.each(cases)('TC-C-3160 %s gives the default for that part, a note when it is bad, and no rewrite', async (search, note, firstTicker) => {
    const { router } = renderApp(`/portfolios${search}`, many(51))
    const t = await table()
    expect(tickers(t)[0]).toBe(firstTicker === 'S001' && search.startsWith('?sort=ticker') ? 'S001' : firstTicker)
    const notes = screen.queryAllByRole('status').filter((s) => s.textContent && /isn't|is not a page|does not exist/.test(s.textContent))
    if (note) expect(notes.map((n) => n.textContent).join(' ')).toMatch(note)
    else expect(notes).toHaveLength(0)
    expect(router.state.location.search).toBe(search)
  })
})

describe('TC-C-3161 the address follows the sort and the page', () => {
  it('TC-C-3161 Name writes ?sort=name (page dropped), again adds dir=desc, back to the default removes both; every change is a replace; a reload keeps sort and page', async () => {
    const { router, unmount } = renderApp('/portfolios?page=2', many(51))
    const user = userEvent.setup()
    await table()
    const settled = async (search: string) => {
      await waitFor(() => expect(router.state.location.search).toBe(search))
      expect(router.state.historyAction).not.toBe('PUSH')
    }
    const press = async (name: string) => {
      await user.click(within(await table()).getByRole('button', { name }))
    }
    await press('Sort by Name')
    await settled('?sort=name')
    await waitFor(async () => expect(sortAria(await table())).toEqual([['Name', 'ascending']]))
    await press('Sort by Name')
    await settled('?sort=name&dir=desc')
    await waitFor(async () => expect(sortAria(await table())).toEqual([['Name', 'descending']]))
    await press('Sort by Cost ฿')
    await settled('')
    // The page writes from the address it last rendered: wait for that render before the next press (under coverage it lags).
    await waitFor(async () => expect(sortAria(await table())).toEqual([['Cost ฿', 'descending']]))
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await settled('?page=2')
    await waitFor(async () => expect(tickers(await table())).toEqual(['S001']))
    await press('Sort by Name')
    await settled('?sort=name')
    await waitFor(async () => expect(sortAria(await table())).toEqual([['Name', 'ascending']]))
    await waitFor(async () => expect(tickers(await table())).toHaveLength(50))
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await settled('?sort=name&page=2')
    unmount()
    renderApp('/portfolios?sort=name&page=2', many(51))
    expect(tickers(await table())).toEqual(['S051'])
  })
})

describe('TC-C-3162 the disclosure of a stock held in several portfolios', () => {
  const portfolios = [...OV_A, portfolio('third', 'Third', { currency: 'USD' })]
  const stocks = () => [
    ...ovAStocks().map((s) => (s.ticker === 'ADBE' ? { ...s, portfolios: [...s.portfolios, pos('third', '1.0000', '600.0000', 'USD')] } : s)),
    usStock('NVDA', [['dime', '2.0000', '100.0000'], ['third', '3.0000', '200.0000']]),
  ]

  it('TC-C-3162 two rows open at once; Enter and Space toggle; focus stays; the lines add up and link to their portfolios; PTT has none; the address does not change', async () => {
    const { router } = renderApp('/portfolios', ovApi(portfolios, stocks(), '35'))
    const t = await table()
    const search = router.state.location.search
    const user = userEvent.setup()
    const button = (ticker: string, open = false) => within(t).getByRole('button', { name: `${open ? 'Hide' : 'Show'} portfolios of ${ticker}` })
    expect(within(t).queryByRole('button', { name: /PTT/ })).not.toBeInTheDocument()
    expect(within(t).getByRole('link', { name: 'Dime THB' })).toHaveAttribute('href', '/portfolios/dthb')
    const adbe = button('ADBE')
    expect(adbe).toHaveAttribute('aria-expanded', 'false')
    const controls = adbe.getAttribute('aria-controls')!
    expect(document.getElementById(controls)).toBeNull()
    adbe.focus()
    await user.keyboard('{Enter}')
    const opened = button('ADBE', true)
    expect(opened).toHaveFocus()
    expect(opened).toHaveAttribute('aria-expanded', 'true')
    await user.click(button('NVDA'))
    const lines = (id: string) => within(document.getElementById(id)!).getAllByRole('listitem')
    expect(lines(controls).map((l) => l.textContent)).toEqual(['Dime 10 $500.0000 $5,000.00', 'Main 5 $518.0000 $2,590.00', 'Third 1 $600.0000 $600.00'])
    expect(within(lines(controls)[2]!).getByRole('link', { name: 'Third' })).toHaveAttribute('href', '/portfolios/third')
    // Two are open at once; Space closes one and the block is gone.
    expect(button('NVDA', true)).toHaveAttribute('aria-expanded', 'true')
    opened.focus()
    await user.keyboard(' ')
    expect(button('ADBE')).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById(controls)).toBeNull()
    expect(button('ADBE')).toHaveFocus()
    expect(button('NVDA', true)).toHaveAttribute('aria-expanded', 'true')
    expect(router.state.location.search).toBe(search)
  })
})

describe('TC-C-3163 names are shown as typed', () => {
  const long = 'L'.repeat(100)
  const names = ['R&D <b>Main</b>', 'Main', 'main', 'Main', 'ลงทุนระยะยาว', long]
  const ps = names.map((n, i) => thbPortfolio(`n${i}`, n, '100.00'))
  const stocks = () => [thbStock('MUE', [['n0', '1.0000', '100.0000'], ['n1', '1.0000', '100.0000']], { name: 'Müller & Söhne' }), thbStock('PTTEP', [['n4', '1.0000', '100.0000']], { name: 'ไทยออยล์' })]

  it.each([['en'], ['th']])('TC-C-3163 in %s: markup is text, equal names are two links, the 100-character name is whole, Thai and Latin names stay as typed', async (lang) => {
    await i18n.changeLanguage(lang)
    renderApp('/portfolios', ovApi(ps, stocks(), null))
    const ov = await screen.findByRole('region', { name: /^(Overview|ภาพรวม)$/ })
    const split = within(ov).getAllByRole('table')[0]!
    const links = within(split).getAllByRole('link')
    expect(links.map((a) => a.textContent)).toEqual(names)
    expect(split.querySelector('b')).toBeNull()
    expect(split.textContent).not.toContain('&amp;')
    expect(new Set(links.map((a) => a.getAttribute('href'))).size).toBe(6)
    expect(links[5]).toHaveClass('wrap-anywhere')
    const t = await screen.findByRole('table', { name: /Combined holdings|หุ้นที่ถือรวม/ })
    expect(within(t).getByText('Müller & Söhne')).toHaveAttribute('title', 'Müller & Söhne')
    expect(within(t).getByText('ไทยออยล์')).toBeInTheDocument()
    expect(t.querySelector('b')).toBeNull()
    expect(within(t).getAllByRole('button', { name: /MUE/ })).toHaveLength(1)
  })
})

describe('TC-C-3164 no rate', () => {
  it('TC-C-3164 ADBE and AAPL show — for Cost ฿ and Weight, their USD figures stay, PTT is 100.0, the expanded lines keep USD costs, the unknowns sort last both ways, and the table claims no total', async () => {
    renderApp('/portfolios', ovApi(OV_A, ovAStocks(), null))
    const t = await table()
    const row = (ticker: string) => within(t).getAllByRole('row').find((r) => within(r).queryByRole('link', { name: ticker }))!
    const cells = (ticker: string) => within(row(ticker)).getAllByRole('cell').map((c) => c.textContent)
    expect(cells('ADBE').slice(3)).toEqual(['15', '$506.0000', '$7,590.00', '—not counted', '—not counted'])
    expect(cells('AAPL').slice(3, 6)).toEqual(['2', '$200.0000', '$400.00'])
    expect(cells('PTT').slice(6)).toEqual(['฿34,500.00', '100.0'])
    const user = userEvent.setup()
    await user.click(within(t).getByRole('button', { name: 'Show portfolios of ADBE' }))
    expect(within(document.getElementById(within(t).getByRole('button', { name: 'Hide portfolios of ADBE' }).getAttribute('aria-controls')!)!).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Dime 10 $500.0000 $5,000.00', 'Main 5 $518.0000 $2,590.00'])
    await user.click(within(t).getByRole('button', { name: 'Hide portfolios of ADBE' }))
    for (const dir of ['asc', 'desc']) {
      await user.click(within(await table()).getByRole('button', { name: 'Sort by Cost ฿' }))
      await waitFor(async () => expect(sortAria(await table())).toEqual([['Cost ฿', dir === 'asc' ? 'ascending' : 'descending']]))
      expect(tickers(await table())).toEqual(['PTT', 'AAPL', 'ADBE'])
    }
    expect(t.querySelector('tfoot')).toBeNull()
    expect(rowsOf(t)).toHaveLength(3)
  })
})

describe('TC-C-3165 the tab order', () => {
  it('TC-C-3165 from the title: New portfolio, Set the rate, the By portfolio links, Columns, the sort headers, each disclosure and link, then the cards; no trap; Enter sorts, Space toggles; every button stop has a focus ring', async () => {
    renderApp('/portfolios', ovApi(OV_A, ovAStocks(), null))
    await table()
    const user = userEvent.setup()
    const h1 = screen.getByRole('heading', { level: 1, name: 'Portfolios' })
    h1.focus()
    const seen: string[] = []
    const rings: boolean[] = []
    for (let i = 0; i < 80; i++) {
      await user.tab()
      seen.push(stopsOf())
      const el = document.activeElement as HTMLElement
      if (el.tagName === 'BUTTON') rings.push(/focus-visible/.test(el.className))
      if (seen.at(-1) === 'View Dime') break
    }
    expect(seen.at(-1)).toBe('View Dime')
    const at = (name: string) => seen.indexOf(name)
    const order = ['New portfolio', 'Set the rate', 'Dime', 'Main', 'Dime THB', 'Columns', 'Sort by Ticker', 'Sort by Cost ฿', 'Show portfolios of ADBE', 'ADBE', 'View Dime']
    const where = order.map(at)
    expect(where.every((i) => i >= 0)).toBe(true)
    expect([...where].sort((a, b) => a - b)).toEqual(where)
    expect(seen.every((s) => s !== '')).toBe(true)
    expect(rings.every(Boolean)).toBe(true)
    // Enter on a sort header sorts; Space and Enter on a disclosure toggle.
    const sort = within(await table()).getByRole('button', { name: 'Sort by Ticker' })
    sort.focus()
    await user.keyboard('{Enter}')
    await waitFor(async () => expect(sortAria(await table())).toEqual([['Ticker', 'ascending']]))
    const show = within(await table()).getByRole('button', { name: 'Show portfolios of ADBE' })
    show.focus()
    await user.keyboard('{Enter}')
    expect(within(await table()).getByRole('button', { name: 'Hide portfolios of ADBE' })).toHaveFocus()
    await user.keyboard(' ')
    expect(within(await table()).getByRole('button', { name: 'Show portfolios of ADBE' })).toHaveFocus()
  })
})

describe('TC-C-3167 the language changes labels only', () => {
  it('TC-C-3167 sorted by Name on page 2 the address, the rows and the numbers are the same in English and Thai', async () => {
    const read = async () => {
      const { router, unmount } = renderApp('/portfolios?sort=name&page=2', many(51))
      const t = await screen.findByRole('table', { name: /Combined holdings|หุ้นที่ถือรวม/ })
      const out = { search: router.state.location.search, rows: rowsOf(t).map((r) => r.slice(1)) }
      unmount()
      return out
    }
    const en = await read()
    await i18n.changeLanguage('th')
    const th = await read()
    expect(th.search).toBe('?sort=name&page=2')
    expect(th).toEqual(en)
    expect(en.rows).toHaveLength(1)
  })
})
