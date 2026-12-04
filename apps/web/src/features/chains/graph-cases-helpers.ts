import { expect } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import type { Stock } from '@/features/stocks/types'
import type { StockOverrides } from '@/test/stock-fixtures'
import { held, inChain, stockOf, TH } from './cases-helpers'

export { held, stockOf, TH, inChain }

/** The graph region of a chain, found by its label. */
export const canvas = (title: string | RegExp, timeout = 8000) =>
  screen.findByRole('region', { name: typeof title === 'string' ? `Graph of ${title}` : title }, { timeout })
export const chainNav = () => screen.getByRole('navigation', { name: 'Chains' })
export const linkIn = (name: RegExp | string) => within(chainNav()).getByRole('link', { name })
export const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')
export const pressedNow = (name: string, value: 'true' | 'false') => waitFor(() => expect(pressed(name)).toBe(value))
/** Waits until the drawn chain is `title` (the address changes before the page does). */
export const drawn = (title: string) => canvas(title)

/** A `matchMedia` for one width: `max-width: 767px` matches below 768, reduced motion only when asked. */
export function mediaFor(width: number, opts: { reduce?: boolean } = {}) {
  return (query: string) => ({
    matches: query.includes('max-width: 767px') ? width < 768 : query.includes('reduce') ? opts.reduce === true : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })
}

/** Stocks of one chain placed by `[ticker, position, extra]` rows, creation order = row order. */
export function chainOf(name: string, rows: Array<[string, string | null, StockOverrides?]>): Stock[] {
  return rows.map(([ticker, position, extra]) => stockOf(ticker, { name: `${ticker} Inc.`, valueChain: name, valueChainPosition: position, ...extra }))
}

const THB = (shares: string | null, cost: string | null) => held(shares, cost, 'THB')

/** Dataset VCG-D of test-cases.md (layout edges, one user). */
export function vcgD(): Stock[] {
  return [
    ...chainOf('Wide', [
      ['W1', 'Upstream'],
      ['I1', 'Integrated', { holding: THB('1', '500.00') }],
      ['I2', 'Integrated', { holding: THB('1', '900.00') }],
      ['I3', 'Integrated', { holding: THB(null, null) }],
      ['I4', 'Integrated'],
      ['I5', 'Integrated'],
      ['I6', 'Integrated'],
      ['I7', 'Integrated'],
      ['N1', 'None', { holding: THB('1', '80000.00') }],
      ['N2', 'None'],
    ]),
    ...chainOf('Unplaced', [
      ['U1', 'None'],
      ['U2', 'None'],
    ]),
    ...chainOf('Solo', [['S1', 'Downstream']]),
  ]
}

/** What the text of a Graph stage heading and its counts line reads, per stage: `{ Upstream: ['2 stocks · …'] }`. */
export function stageFigures(root: HTMLElement): Record<string, string> {
  const out: Record<string, string> = {}
  for (const h of Array.from(root.querySelectorAll('h3'))) {
    // In Lanes the heading sits in a row with the area's [+]; the counts line is in the section around it.
    let box = h.parentElement as HTMLElement
    if (!box.querySelector('p')) box = box.parentElement as HTMLElement
    out[h.textContent ?? ''] = (box.querySelector('p')?.textContent ?? '').trim()
  }
  return out
}
