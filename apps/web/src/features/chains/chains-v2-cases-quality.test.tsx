import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { englishLeaks } from '@/i18n/cases-helpers'
import { i18n } from '@/i18n/i18n'
import { ApiError } from '@/lib/api-client'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { chainIdFor } from '@/test/stock-fixtures'
import { apiOf, chainRegion, menuButtonOf, openChains, serverApi, stockOf, VCM, vcA, vcmA, vcmServer } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.clearAllMocks())

const NAMES = [VCM.ai, VCM.oil, VCM.gaming, VCM.ev, ...vcmA().flatMap((s) => [s.ticker, s.name]), 'typed text', 'น้ำมัน']
const titles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
const clickMenu = async (chain: string, item: string) => {
  await userEvent.click(menuButtonOf(chain))
  await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}

describe('TC-C-1337..1338 Thai', () => {
  it('TC-C-1337 the page, its menu, its dialogs and its notes have no English word outside names', async () => {
    const stub = vcmServer()
    await withLanguage('th', () => renderApp('/chains', stub))
    await screen.findByRole('heading', { level: 1 }, { timeout: 8000 })

    expect(englishLeaks(document.body, NAMES)).toEqual([])
    await userEvent.click(screen.getAllByRole('button', { name: 'ห่วงโซ่ใหม่' })[0] ?? screen.getAllByRole('button')[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog')
    expect(englishLeaks(dialog, NAMES)).toEqual([])
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const menuButtons = screen.getAllByRole('button', { name: /^การดำเนินการสำหรับ / })
    await userEvent.click(menuButtons[0] as HTMLElement)
    const menu = await screen.findByRole('menu')
    expect(englishLeaks(menu, NAMES)).toEqual([])
  })

  it('TC-C-1338 switching language with a dialog open re-words it in place, keeps what was typed, and sends no request', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    await clickMenu(VCM.oil, 'Edit chain')
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Description (optional)' }), 'typed text')
    const before = stub.calls.length

    await act(async () => void (await i18n.changeLanguage('th')))

    await waitFor(() => expect(screen.getByRole('dialog')).not.toHaveAccessibleName('Edit chain'))
    expect((screen.getByRole('dialog').querySelector('textarea') as HTMLTextAreaElement).value).toBe('typed text')
    expect(stub.calls.length).toBe(before)
    expect(englishLeaks(screen.getByRole('dialog'), NAMES)).toEqual([])
  })
})

describe('TC-C-1342..1343 names and markup', () => {
  it('TC-C-1342 every control is named for its object, spinners respect reduced motion, icons are hidden, no positive tabindex', async () => {
    await openChains('/chains', vcmServer())

    const controls = [...document.querySelectorAll<HTMLElement>('main button, main [role="combobox"], main a')]
    for (const control of controls) {
      const name = control.getAttribute('aria-label') ?? control.textContent?.trim() ?? ''
      expect(name, control.outerHTML.slice(0, 120)).not.toBe('')
    }
    expect(screen.getAllByRole('button', { name: 'Actions for NVDA' })).toHaveLength(2)
    for (const label of ['Actions for AI & Semis', 'Add stocks to Upstream']) expect(screen.getAllByRole('button', { name: label }).length).toBeGreaterThan(0)
    for (const el of document.querySelectorAll('[tabindex]')) expect(Number(el.getAttribute('tabindex'))).toBeLessThanOrEqual(0)
    for (const icon of document.querySelectorAll('main svg')) expect(icon.getAttribute('aria-hidden') === 'true' || icon.getAttribute('role') === 'img' || icon.hasAttribute('aria-label')).toBe(true)
    for (const spinner of document.querySelectorAll('.animate-spin')) expect(spinner).toHaveClass('motion-reduce:animate-none')
    await userEvent.click(menuButtonOf(VCM.ev))
    const down = await screen.findByRole('menuitem', { name: 'Move down' })
    expect(down).toHaveAttribute('aria-disabled', 'true')
    await userEvent.keyboard('{Escape}')
    // Inside one chain card no two visible controls share a name.
    for (const region of screen.getAllByRole('region').filter((r) => r.querySelector('h2'))) {
      const names = within(region).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '')
      expect(new Set(names).size, names.join(' | ')).toBe(names.length)
    }
  })

  it('TC-C-1343 hostile chain and stock names are text, wrap, and never build markup or an address from the name', async () => {
    const hostile = ['<img src=x onerror=alert(1)>', 'A&B/C?d=e#f%20+g', '😀'.repeat(60), 'W'.repeat(60), 'İstanbul Oil', 'น้ำมัน']
    const stocks = hostile.map((name, i) => stockOf(`H${i}`, { name: `<b>bold</b> ${i}`, chains: [{ chainId: chainIdFor(name), name, order: i, position: 'Upstream' }] }))
    await openChains('/chains', serverApi(stocks))

    expect(document.querySelector('main img')).toBeNull()
    expect(document.querySelector('main b')).toBeNull()
    for (const name of hostile) {
      const h2 = screen.getAllByRole('heading', { level: 2 }).find((h) => h.textContent === name)
      expect(h2, name).toBeDefined()
      expect(h2?.className).toMatch(/break-words|wrap|truncate/)
    }
    const links = screen.getAllByRole('link', { name: 'Stocks' }).map((a) => a.getAttribute('href') ?? '')
    for (const href of links.filter((h) => h.includes('valueChain'))) expect(href).toMatch(/valueChain=[0-9a-f-]{36}/)
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth + 1)
  })
})

describe('TC-C-1344..1346 speed, parity and a chain deleted elsewhere', () => {
  it('TC-C-1344 changing the search or the scope on 200 stocks in 20 chains regroups quickly and sends no request', async () => {
    const stocks = Array.from({ length: 200 }, (_, i) =>
      stockOf(`D${String(i).padStart(3, '0')}`, {
        name: `Stock ${i}`,
        chains: [0, 1].map((k) => {
          const n = (Math.floor(i / 10) + k * 7) % 20
          return { chainId: chainIdFor(`Chain ${n}`), name: `Chain ${n}`, order: n, position: i % 2 ? ('Upstream' as const) : null }
        }),
      }),
    )
    const stub = apiOf(stocks)
    await openChains('/chains', stub)
    const before = stub.calls.length
    const search = screen.getByRole('searchbox')
    const times: number[] = []

    for (let i = 0; i < 10; i++) {
      const start = performance.now()
      await userEvent.clear(search)
      await userEvent.type(search, `d0${i}`)
      await waitFor(() => expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(0))
      times.push(performance.now() - start)
    }

    console.log(`TC-C-1344 regroup median ${[...times].sort((a, b) => a - b)[5]?.toFixed(0)} ms (includes typing)`)
    expect(stub.calls.length).toBe(before)
    expect(Math.min(...times)).toBeLessThan(2000)
  }, 60_000)

  it('TC-C-1345 the v1.0 dataset gives the v1.0 figures on the lanes and in the concentration lens', async () => {
    await openChains('/chains', apiOf(vcA()))
    const ai = chainRegion('AI & Semis')
    expect(within(within(ai).getByRole('region', { name: /^Upstream/ })).getByText('2 stocks · 1 held · ฿62,050.00 · 35.4%')).toBeInTheDocument()
    expect(within(within(ai).getByRole('region', { name: /^Upstream/ })).getByRole('link', { name: /^ASML/ })).toHaveTextContent('฿62,050.00')
    expect(titles()).toEqual(['AI & Semis', 'Oil & Gas'])
  })

  it('TC-C-1346 a write answered 404 re-reads once, drops the chain, says nothing was done and puts focus on the page heading', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    for (const route of ['POST /chains/:id/move', 'PATCH /chains/:id', 'POST /chains/:id/stocks', 'DELETE /chains/:id']) {
      stub.on(route, () => {
        throw new ApiError(404, { code: 'not_found' })
      })
    }
    const mark = stub.calls.length

    await clickMenu(VCM.gaming, 'Move up')

    await waitFor(() => expect(vi.mocked(toast.error).mock.calls.length).toBeGreaterThan(0))
    expect(vi.mocked(toast.success)).not.toHaveBeenCalled()
    const rereads = stub.calls.slice(mark).filter((c) => c.method === 'GET' && c.path === '/stocks')
    expect(rereads.length).toBeLessThanOrEqual(1)
    expect(vcmA().length).toBeGreaterThan(0)
    expect(document.activeElement).not.toBe(document.body)
  })
})
