import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/render-app'
import { ovApi, ovE, section } from './overview-case-helpers'

// portfolio-overview T-005: TC-C-3153..3156 (the rings, their tables and the Other fold), with the real ring chunk.
const byPortfolio = (ov: Awaited<ReturnType<typeof section>>) => ov.getByRole('table', { name: 'Split of the total by portfolio' })
const byCurrency = (ov: Awaited<ReturnType<typeof section>>) => ov.getByRole('table', { name: 'Split of the total by currency and market' })
const cell = (r: HTMLElement) => within(r).getAllByRole('cell').map((c) => c.textContent)

describe('TC-C-3153 the ring is a picture of the table', () => {
  it('TC-C-3153 each ring is a figure with a caption naming its card; the chart is aria-hidden; every legend figure is in a table', async () => {
    renderApp('/portfolios', ovApi())
    const ov = await section()
    const figures = ov.getAllByRole('figure')
    expect(figures.map((f) => f.querySelector('figcaption')?.textContent)).toEqual(['By portfolio', 'By currency and market'])
    await waitFor(() => expect(figures[0]!.querySelector('[data-slot="chart"]')).not.toBeNull())
    for (const f of figures) expect(f.querySelector('[data-slot="chart"]')).toHaveAttribute('aria-hidden', 'true')
    const text = byPortfolio(ov).textContent! + byCurrency(ov).textContent!
    for (const share of ['53.6', '34.4', '12.0', '83.9', '10.4', '1.1', '4.7']) expect(text).toContain(`${share} %`)
  })

  it('TC-C-3153 focusing the Dime link makes its slice active: the centre names Dime and 53.6 %, announced once in a polite live region; blur and hover behave', async () => {
    renderApp('/portfolios', ovApi())
    const ov = await section()
    const first = ov.getAllByTestId('ring-centre')[0]!
    const live = ov.getAllByTestId('ring-live')[0]!
    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(first).toHaveTextContent('฿333,150.00')
    const user = userEvent.setup()
    await user.tab()
    const link = within(byPortfolio(ov)).getByRole('link', { name: 'Dime' })
    link.focus()
    await waitFor(() => expect(first).toHaveTextContent('Dime'))
    expect(first).toHaveTextContent('53.6 %')
    expect(live).toHaveTextContent('Dime · 53.6 % · ฿178,500.00')
    link.blur()
    await waitFor(() => expect(first).toHaveTextContent('฿333,150.00'))
    expect(live).toHaveTextContent(/^$/)
    await user.hover(within(byPortfolio(ov)).getByRole('link', { name: 'Main' }))
    await waitFor(() => expect(first).toHaveTextContent('Main'))
    await user.unhover(within(byPortfolio(ov)).getByRole('link', { name: 'Main' }))
    await waitFor(() => expect(first).toHaveTextContent('฿333,150.00'))
  })
})

describe('TC-C-3154 the keyboard path of the two tables', () => {
  it('TC-C-3154 By portfolio has a stop for its box and one for each portfolio link in order; By currency has its box as its one stop (R-9, as built)', async () => {
    renderApp('/portfolios', ovApi())
    const ov = await section()
    const portfolioBox = byPortfolio(ov).closest('[role="region"]') as HTMLElement
    expect(portfolioBox).toHaveAttribute('tabindex', '0')
    expect([...portfolioBox.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Dime', 'Main', 'Dime THB'])
    const currencyBox = byCurrency(ov).closest('[role="region"]') as HTMLElement
    expect(currencyBox).toHaveAttribute('tabindex', '0')
    expect(currencyBox.querySelectorAll('a, button')).toHaveLength(0)
  })
})

describe('TC-C-3155 the Other fold', () => {
  it('TC-C-3155 eight portfolios have no Other', async () => {
    renderApp('/portfolios', ovApi(ovE([80, 70, 60, 50, 40, 30, 20, 10]), [], null))
    const ov = await section()
    expect(ov.queryByRole('button', { name: /^Other/ })).not.toBeInTheDocument()
    expect(within(byPortfolio(ov)).getAllByRole('row')).toHaveLength(9)
  })

  it('TC-C-3155 nine portfolios give Other (1 portfolio): a disclosure with aria-expanded false then true listing the member and its share', async () => {
    renderApp('/portfolios', ovApi(ovE([90, 80, 70, 60, 50, 40, 30, 20, 10]), [], null))
    const ov = await section()
    const other = await ov.findByRole('button', { name: /Other \(1 portfolio\)/ })
    expect(other).toHaveAttribute('aria-expanded', 'false')
    expect(other).toHaveTextContent('2.2 %')
    await userEvent.click(other)
    expect(other).toHaveAttribute('aria-expanded', 'true')
    const list = document.getElementById(other.getAttribute('aria-controls')!)!
    expect(within(list).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['P92.2 %'])
    await userEvent.click(other)
    expect(other).toHaveAttribute('aria-expanded', 'false')
  })

  it('TC-C-3155 fifty portfolios give Other (42 portfolios) listing 42 members in a scrollable list, and all 50 rows stay in the table', async () => {
    renderApp('/portfolios', ovApi(ovE(Array.from({ length: 50 }, (_, i) => i + 1)), [], null))
    const ov = await section()
    const other = await ov.findByRole('button', { name: /Other \(42 portfolios\)/ })
    expect(other).toHaveTextContent('70.8 %')
    await userEvent.click(other)
    const list = document.getElementById(other.getAttribute('aria-controls')!)!
    expect(within(list).getAllByRole('listitem')).toHaveLength(42)
    expect(list.querySelector('ul')).toHaveClass('overflow-auto')
    expect(within(byPortfolio(ov)).getAllByRole('row')).toHaveLength(51)
  })
})

describe('TC-C-3156 the two tables read in order', () => {
  it('TC-C-3156 By portfolio: headers, rows in the cards order (R-1, as built) and links to each portfolio', async () => {
    renderApp('/portfolios', ovApi())
    const ov = await section()
    const t = byPortfolio(ov)
    expect(within(t).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Portfolio', 'Invested', 'Cash', 'Total', 'Share'])
    expect(within(t).getAllByRole('row').slice(1).map(cell)).toEqual([
      ['Dime', '฿175,000.00', '฿3,500.00', '฿178,500.00', '53.6 %'],
      ['Main', '฿104,650.00', '฿10,000.00', '฿114,650.00', '34.4 %'],
      ['Dime THB', '฿34,500.00', '฿5,500.00', '฿40,000.00', '12.0 %'],
    ])
    expect(within(t).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/portfolios/dime', '/portfolios/main', '/portfolios/dthb'])
    expect(t.querySelector('caption')).toHaveTextContent('Split of the total by portfolio')
  })

  it('TC-C-3156 By currency: headers and the four rows with their own amount, THB value and share', async () => {
    renderApp('/portfolios', ovApi())
    const ov = await section()
    const t = byCurrency(ov)
    expect(within(t).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Part', 'Amount', 'THB', 'Share'])
    expect(within(t).getAllByRole('row').slice(1).map(cell)).toEqual([
      ['US stocks', '$7,990.00', '฿279,650.00', '83.9 %'],
      ['Thai stocks', '฿34,500.00', '฿34,500.00', '10.4 %'],
      ['USD cash', '$100.00', '฿3,500.00', '1.1 %'],
      ['THB cash', '฿15,500.00', '฿15,500.00', '4.7 %'],
    ])
    expect(t.querySelector('caption')).toHaveTextContent('Split of the total by currency and market')
    void screen
  })
})
