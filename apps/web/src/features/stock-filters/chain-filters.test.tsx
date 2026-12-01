import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { chainStocksHref } from '@/features/chains/chains-model'
import { concentrationHref } from '@/features/concentration/concentration-model'
import { englishLeaks } from '@/i18n/cases-helpers'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { withLanguage } from '@/test/i18n'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'

describe('chain links and Thai chain labels (value chains v2.0, T-006)', () => {
  it('TC-U-1364: links write chain ids', () => {
    const filters = { q: '', picks: new Map([['market' as const, new Set<string | null>(['TH'])], ['valueChain' as const, new Set<string | null>(['old'])]]) }
    expect(chainStocksHref('held', filters, A)).toBe(`/stocks?market=TH&held=yes&valueChain=${A}`)
    expect(chainStocksHref('L1', { q: '', picks: new Map() }, null)).toBe('/lists/L1?valueChain=')
    expect(concentrationHref('held', { q: '', picks: new Map([['market', new Set<string | null>(['TH'])]]) }, 'valueChain')).toBe(
      '/concentration?scope=held&lens=valueChain&measure=count&market=TH',
    )
  })

  it('TC-U-1365: the position filter is worded in Thai with chain names as typed', async () => {
    const chain = (id: string, name: string, order: number, position: 'Upstream' | null) => ({ chainId: id, name, order, position })
    const stocks = [
      makeStock({ ticker: 'S1', chains: [chain(A, 'AI & Semis', 1, 'Upstream'), chain(B, 'Gaming', 0, null)] }),
      makeStock({ ticker: 'S2', chains: [chain(A, 'AI & Semis', 1, 'Upstream')] }),
    ]
    const api = new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] }, 'GET /settings': DEFAULT_SETTINGS })
    await withLanguage('th', () => renderApp('/stocks', api))
    await screen.findByRole('table')
    await userEvent.click(screen.getByRole('button', { name: /^ตัวกรอง/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /ตำแหน่งในห่วงโซ่คุณค่า/ }))
    const group = within(dialog).getByRole('group', { name: /ตำแหน่งในห่วงโซ่คุณค่า/ })

    const labels = within(group).getAllByRole('checkbox').map((c) => c.getAttribute('aria-label'))
    expect(labels).toEqual(['Gaming › ไม่ระบุตำแหน่ง, 1 หุ้น', 'AI & Semis › ต้นน้ำ, 2 หุ้น', 'ไม่ระบุ, 0 หุ้น'])
    expect(englishLeaks(group, ['AI & Semis', 'Gaming'])).toEqual([])
  })

  it('TC-U-1366: a stock in two chains counts in both groups on the concentration page, with the multi-value note', async () => {
    const chain = (id: string, name: string, order: number) => ({ chainId: id, name, order, position: null })
    const stocks = [
      makeStock({ ticker: 'S1', chains: [chain(A, 'AI & Semis', 1), chain(B, 'Gaming', 0)] }),
      makeStock({ ticker: 'S2', chains: [chain(A, 'AI & Semis', 1)] }),
    ]
    const api = new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] }, 'GET /settings': DEFAULT_SETTINGS })
    renderApp('/concentration?lens=valueChain', api)
    await screen.findByRole('table', {}, { timeout: 8000 })
    const row = (name: string) => screen.getByRole('button', { name: `Show stocks in ${name}` }).closest('tr') as HTMLElement
    expect(within(row('AI & Semis')).getByText('100.0%')).toBeInTheDocument()
    expect(within(row('Gaming')).getByText('50.0%')).toBeInTheDocument()
    expect(screen.getByText(/A stock with several value chains counts in each of them/)).toBeInTheDocument()
  })
})
