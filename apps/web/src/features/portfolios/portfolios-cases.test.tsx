import type { PortfolioSummary } from '@investhesis/domain'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { englishLeaks } from '@/i18n/cases-helpers'
import { renderApp } from '@/test/render-app'
import { withLanguage } from '@/test/i18n'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const STAMP = '2026-01-01T00:00:00.000Z'
const pf = (id: string, name: string, extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id, name, description: null, currency: null, createdAt: STAMP, updatedAt: STAMP, heldStocks: 0, transactions: 0, costBasis: { USD: null, THB: null }, cash: { THB: '0.0000', USD: '0.0000' }, ...extra,
})
const dime = pf('d', 'Dime', { heldStocks: 2, transactions: 5, costBasis: { USD: '1520.00', THB: '3500.00' } })
const empty = pf('e', 'Empty')
const stocks = [
  makeStock({ id: 'n', ticker: 'NVDA', name: 'NVIDIA Corp.', market: 'US', portfolios: [{ portfolioId: 'd', shares: '10.0000', averageCost: '152.0000', costCurrency: 'USD' }] }),
  makeStock({ id: 'p', ticker: 'PTT', name: 'PTT Public', market: 'TH', portfolios: [{ portfolioId: 'd', shares: '100.0000', averageCost: '35.0000', costCurrency: 'THB' }] }),
]
const api = (rate: string | null) =>
  new StubApi({ 'GET /portfolios': { items: [dime, empty] }, 'GET /settings': { ...DEFAULT_SETTINGS, usdThbRate: rate }, 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] } })
// User data: portfolio names and the sample stocks.
const DATA = ['Dime', 'Empty', 'NVDA', 'PTT', 'NVIDIA', 'Corp', 'Public']

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []))

describe('portfolios in Thai', () => {
  it('TC-C-1980: the list, its menu and every dialog have no English text', async () => {
    await withLanguage('th', async () => {
      renderApp('/portfolios', api('35'))
      await screen.findByRole('heading', { level: 1, name: 'พอร์ต' })
      expect(englishLeaks(document.body, DATA)).toEqual([])
      await userEvent.click(screen.getByRole('button', { name: 'การดำเนินการของ Dime' }))
      expect(englishLeaks(document.body, DATA)).toEqual([])
      await userEvent.keyboard('{Escape}')
      await userEvent.click(screen.getAllByRole('button', { name: 'สร้างพอร์ตใหม่' })[0] as HTMLElement)
      const dialog = await screen.findByRole('dialog')
      await userEvent.click(within(dialog).getByRole('button', { name: 'สร้าง' }))
      expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
      expect(englishLeaks(document.body, DATA)).toEqual([])
    })
  })

  it('TC-C-1981: the detail page has no English text, with and without a rate', async () => {
    await withLanguage('th', async () => {
      const { unmount } = renderApp('/portfolios/d', api(null))
      await screen.findByRole('heading', { level: 1, name: 'Dime' })
      expect(englishLeaks(document.body, DATA)).toEqual([])
      unmount()
      renderApp('/portfolios/d', api('35'))
      await screen.findByRole('heading', { level: 1, name: 'Dime' })
      expect(englishLeaks(document.body, DATA)).toEqual([])
    })
  })
})

describe('portfolios sources', () => {
  const files = walk(import.meta.dirname)
  it('TC-C-1982: nothing the investor typed is run as markup, and no request bypasses the API client', () => {
    expect(files.length).toBeGreaterThan(8)
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/dangerouslySetInnerHTML|\.innerHTML|insertAdjacentHTML|DOMParser|['"](react-markdown|marked|dompurify)['"]/i)
      expect(text, file).not.toMatch(/\bconsole\.log\b|(^|[^.\w])fetch\(|XMLHttpRequest/)
    }
  })
})
