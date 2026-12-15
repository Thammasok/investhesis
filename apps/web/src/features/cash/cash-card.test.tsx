import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { portfolio } from './cash-test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

describe('portfolio cards show cash', () => {
  it('TC-U-3246 each card has a Cash line with both currencies, zero included', async () => {
    const dime = portfolio({ id: 'd1', name: 'Dime', cash: { THB: '12500.0000', USD: '310.2500' } })
    const main = portfolio({ id: 'm1', name: 'Main', cash: { THB: '0.0000', USD: '0.0000' } })
    renderApp('/portfolios', new StubApi({ 'GET /portfolios': { items: [dime, main] }, 'GET /settings': DEFAULT_SETTINGS }))
    const card = async (name: string) => (await screen.findByRole('heading', { name })).closest('[data-slot="card"]') as HTMLElement
    const line = (text: string) => (_: string, el: Element | null) => el?.tagName === 'P' && el.textContent === text
    expect(within(await card('Dime')).getByText(line('Cash ฿12,500.00 · $310.25'))).toBeInTheDocument()
    expect(within(await card('Main')).getByText(line('Cash ฿0.00 · $0.00'))).toBeInTheDocument()
  })
})
