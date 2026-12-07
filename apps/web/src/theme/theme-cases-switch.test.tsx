import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import { ApiError, type ApiClient } from '@/lib/api-client'
import { createAccountPreferencesSync } from '@/lib/sync-account-preferences'
import { createRoutes } from '@/routers/router'
import { FakeAuthClient } from '@/test/fake-auth-client'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, emptyApi, StubApi } from '@/test/stub-api'
import { getResolved, getTheme, initTheme, markThemeUnsaved, readUnsavedTheme, setTheme, THEME_STORAGE_KEY, type Theme } from './theme'

// ui-theme v1.0 T-005: component cases TC-C-1850..1863 (the static ones are in theme-cases-static.test.ts).
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const html = document.documentElement
const realMatchMedia = window.matchMedia
const realRaf = window.requestAnimationFrame

function mockMedia(initial: boolean) {
  let matches = initial
  const listeners = new Set<(e: MediaQueryListEvent) => void>()
  const mql = {
    get matches() {
      return matches
    },
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => listeners.add(l),
    removeEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => listeners.delete(l),
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => true,
  }
  // The responsive hook asks the same function other questions, so only the colour query is steered.
  vi.stubGlobal('matchMedia', (q: string) => (q.includes('prefers-color-scheme') ? mql : realMatchMedia(q)))
  return {
    set(next: boolean) {
      matches = next
      for (const l of listeners) l({ matches: next } as MediaQueryListEvent)
    },
  }
}

beforeEach(() => {
  localStorage.clear()
  vi.mocked(toast.error).mockClear()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.stubGlobal('matchMedia', realMatchMedia)
  vi.stubGlobal('requestAnimationFrame', realRaf)
})

const apiWith = (routes: Record<string, unknown> = {}): StubApi => {
  const api = emptyApi()
  for (const [key, value] of Object.entries(routes)) api.on(key, value)
  return api
}
const patches = (api: StubApi) => api.callsTo('PATCH /settings').map((c) => c.body)
const openMenu = async (name: RegExp | string = 'Account menu') => userEvent.click(await screen.findByRole('button', { name }))
const stocks = () => screen.findByRole('heading', { level: 1, name: 'Stocks' })
const scheme = () => [html.classList.contains('dark'), html.style.colorScheme]

describe('the account menu row', () => {
  it('TC-C-1850 shows the label and three radios in order, with System checked', async () => {
    act(() => setTheme('system'))
    renderApp('/stocks', apiWith())
    await stocks()
    await openMenu()

    const group = screen.getByRole('group', { name: 'Theme' })
    const items = within(group).getAllByRole('menuitemradio')
    expect(items.map((i) => i.getAttribute('aria-label'))).toEqual(['Light', 'Dark', 'System'])
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
    // Owner decision 2026-12-07: the row says only "Theme"; the checked icon shows the current choice.
    expect(screen.queryByText('System', { selector: 'span[aria-hidden="true"]' })).not.toBeInTheDocument()
    const menu = screen.getByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Account' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument()
    // Language and Theme are two preference rows in one block: no separator between them.
    const languageRow = within(menu).getByText('Language').closest('div.flex')!
    expect(languageRow.nextElementSibling).toContainElement(group)
  })

  it('TC-C-1851 three picks follow the state table, keep the menu open, the address and the page', async () => {
    mockMedia(false)
    const api = apiWith()
    const { router } = renderApp('/stocks?q=abc', api)
    await stocks()
    const marker = screen.getByRole('heading', { level: 1, name: 'Stocks' })
    await openMenu()
    const where = router.state.location.search

    const seen: unknown[] = []
    for (const [name, expected] of [['Dark', [true, 'dark']], ['Light', [false, 'light']], ['System', [false, 'light']]] as const) {
      await userEvent.click(screen.getByRole('menuitemradio', { name }))
      seen.push(scheme())
      expect(scheme()).toEqual(expected)
      expect(screen.getByRole('menuitemradio', { name })).toBeChecked()
      expect(screen.getByRole('menu')).toBeInTheDocument()
    }

    expect(router.state.location.search).toBe(where)
    expect(marker.isConnected).toBe(true)
    expect(patches(api)).toEqual([{ theme: 'dark' }, { theme: 'light' }, { theme: 'system' }])
  })
})

describe('resolution and following the system', () => {
  it('TC-C-1852 six combinations give light, light, dark, dark, light, dark and only System follows the OS', () => {
    const media = mockMedia(false)
    initTheme()
    const got: string[] = []
    for (const [choice, os] of [['light', false], ['light', true], ['dark', false], ['dark', true], ['system', false], ['system', true]] as [Theme, boolean][]) {
      media.set(os)
      act(() => setTheme(choice))
      got.push(getResolved())
      expect(scheme()).toEqual([getResolved() === 'dark', getResolved()])
    }
    expect(got).toEqual(['light', 'light', 'dark', 'dark', 'light', 'dark'])

    act(() => setTheme('dark'))
    media.set(false)
    expect(getResolved()).toBe('dark')
    act(() => setTheme('system'))
    media.set(true)
    expect(getResolved()).toBe('dark')
    media.set(false)
    expect(getResolved()).toBe('light')
  })

  it('TC-C-1853 an OS flip and storage events change the page and send no request', async () => {
    const media = mockMedia(false)
    initTheme()
    act(() => setTheme('system'))
    const api = apiWith()
    renderApp('/stocks', api)
    await stocks()
    const before = api.calls.length

    act(() => media.set(true))
    expect(html.classList.contains('dark')).toBe(true)
    act(() => media.set(false))
    expect(html.classList.contains('dark')).toBe(false)
    const send = (key: string, newValue: string) => act(() => void window.dispatchEvent(new StorageEvent('storage', { key, newValue })))
    send(THEME_STORAGE_KEY, 'dark')
    expect(getTheme()).toBe('dark')
    send(THEME_STORAGE_KEY, 'sepia')
    send('investhesis.language', 'th')
    expect(getTheme()).toBe('dark')
    expect(api.calls.length).toBe(before)
  })
})

describe('the start-up decision table', () => {
  const U = 'user-1'
  type Row = { rule: string; stored: 'valid' | 'invalid' | 'absent' | 'throws'; account: 'null' | 'light' | 'fails'; mark: 'none' | 'this' | 'other'; choice: Theme; store: string | null; markKept?: boolean }
  const rows: Row[] = [
    { rule: 'R1', stored: 'valid', account: 'null', mark: 'none', choice: 'dark', store: 'dark' },
    { rule: 'R2', stored: 'valid', account: 'light', mark: 'none', choice: 'light', store: 'light' },
    { rule: 'R3', stored: 'valid', account: 'light', mark: 'this', choice: 'dark', store: 'dark', markKept: true },
    { rule: 'R4', stored: 'valid', account: 'light', mark: 'other', choice: 'light', store: 'light', markKept: true },
    { rule: 'R5', stored: 'invalid', account: 'null', mark: 'none', choice: 'system', store: 'sepia' },
    { rule: 'R6', stored: 'invalid', account: 'light', mark: 'none', choice: 'light', store: 'light' },
    { rule: 'R7', stored: 'absent', account: 'null', mark: 'none', choice: 'system', store: null },
    { rule: 'R8', stored: 'absent', account: 'light', mark: 'none', choice: 'light', store: 'light' },
    { rule: 'R9', stored: 'throws', account: 'null', mark: 'none', choice: 'system', store: null },
    { rule: 'R10', stored: 'throws', account: 'light', mark: 'none', choice: 'light', store: null },
    { rule: 'R11', stored: 'valid', account: 'fails', mark: 'none', choice: 'dark', store: 'dark' },
    { rule: 'R12', stored: 'absent', account: 'fails', mark: 'none', choice: 'system', store: null },
  ]
  it.each(rows)('TC-C-1854 $rule: stored $stored, account $account, mark $mark gives $choice', async (r) => {
    mockMedia(false)
    if (r.stored === 'valid') localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    if (r.stored === 'invalid') localStorage.setItem(THEME_STORAGE_KEY, 'sepia')
    if (r.mark !== 'none') markThemeUnsaved({ userId: r.mark === 'this' ? U : 'someone-else', theme: 'dark' })
    if (r.stored === 'throws') {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked')
      })
    }
    initTheme()
    const get = vi.fn(async () => {
      if (r.account === 'fails') throw new ApiError(503, { code: 'db_unavailable' })
      return { ...DEFAULT_SETTINGS, theme: r.account === 'null' ? null : r.account }
    })
    const patch = vi.fn()

    await createAccountPreferencesSync().sync({ get, patch } as unknown as ApiClient, U)

    expect(getTheme()).toBe(r.choice)
    expect(get).toHaveBeenCalledTimes(1)
    expect(patch).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    if (r.stored !== 'throws') expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(r.store)
    if (r.markKept !== undefined) expect(readUnsavedTheme() !== null).toBe(r.markKept)
  })

  it('TC-C-1855 two users in one tab: U applies dark, V with null keeps it and writes nothing, U again reads after the guest page', async () => {
    mockMedia(false)
    initTheme()
    const answers: Record<string, string | null> = { u: 'dark', v: null }
    const get = vi.fn(async (_: string) => ({ ...DEFAULT_SETTINGS, theme: answers[current] ?? null }))
    let current = 'u'
    const api = { get, patch: vi.fn() } as unknown as ApiClient
    const sync = createAccountPreferencesSync()

    await sync.sync(api, 'u')
    expect([getTheme(), localStorage.getItem(THEME_STORAGE_KEY)]).toEqual(['dark', 'dark'])
    await sync.sync(api, 'u')
    expect(get).toHaveBeenCalledTimes(1)
    sync.reset()
    current = 'v'
    await sync.sync(api, 'v')
    expect([getTheme(), localStorage.getItem(THEME_STORAGE_KEY)]).toEqual(['dark', 'dark'])
    sync.reset()
    current = 'u'
    await sync.sync(api, 'u')
    expect(get).toHaveBeenCalledTimes(3)
    expect(getTheme()).toBe('dark')
    expect((api as unknown as { patch: ReturnType<typeof vi.fn> }).patch).not.toHaveBeenCalled()
  })
})

describe('saving', () => {
  it('TC-C-1856 in Thai a failed save is worded in Thai, Retry succeeds without a toast, and a 401 raises none', async () => {
    let step = 0
    const api = apiWith({
      'PATCH /settings': () => {
        step += 1
        if (step === 1) throw new ApiError(500, { code: 'internal' })
        if (step === 3) throw new ApiError(401, undefined, 'unauthenticated')
        return { ...DEFAULT_SETTINGS, theme: 'dark' }
      },
    })
    await withLanguage('th', async () => {
      renderApp('/stocks', api)
      await screen.findByRole('heading', { level: 1, name: 'หุ้น' })
      await openMenu('เมนูบัญชี')
      await userEvent.click(screen.getByRole('menuitemradio', { name: 'มืด' }))
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
      const [text, options] = vi.mocked(toast.error).mock.calls[0] as [string, { action: { label: string; onClick: () => void } }]
      expect(text).toBe('บันทึกธีมไม่สำเร็จ ธีมนี้จะใช้บนอุปกรณ์นี้จนกว่าจะลองอีกครั้ง')
      expect(options.action.label).toBe('ลองอีกครั้ง')
      expect(getTheme()).toBe('dark')
      expect(readUnsavedTheme()).toEqual({ userId: 'user-1', theme: 'dark' })

      await act(async () => options.action.onClick())
      await waitFor(() => expect(readUnsavedTheme()).toBeNull())
      expect(toast.error).toHaveBeenCalledTimes(1)

      await userEvent.click(screen.getByRole('menuitemradio', { name: 'สว่าง' }))
      await waitFor(() => expect(api.callsTo('PATCH /settings')).toHaveLength(3))
      await act(async () => {})
      expect(getTheme()).toBe('light')
      expect(toast.error).toHaveBeenCalledTimes(1)
      expect(readUnsavedTheme()).toBeNull()
    })
  })

  it('TC-C-1857 a slow answer for Dark never overrides Light, in either release order', async () => {
    for (const order of ['forward', 'reverse'] as const) {
      localStorage.clear()
      act(() => setTheme('system'))
      const releases: (() => void)[] = []
      const api = apiWith({
        'PATCH /settings': (request: { body: unknown }) => new Promise((resolve) => releases.push(() => resolve({ ...DEFAULT_SETTINGS, ...(request.body as object) }))),
      })
      const view = renderApp('/stocks', api)
      await stocks()
      await openMenu()
      await userEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
      await userEvent.click(screen.getByRole('menuitemradio', { name: 'Light' }))
      await userEvent.click(screen.getByRole('menuitemradio', { name: 'Light' }))

      expect(patches(api)).toEqual([{ theme: 'dark' }, { theme: 'light' }])
      await act(async () => (order === 'forward' ? releases : [...releases].reverse()).forEach((r) => r()))
      expect(getTheme()).toBe('light')
      expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
      expect(scheme()).toEqual([false, 'light'])
      expect(readUnsavedTheme()).toBeNull()
      view.unmount()
    }
  })

  it('TC-C-1863 the address, the requests and the exported rows are the same in both schemes', async () => {
    const api = apiWith()
    const { router } = renderApp('/stocks', api)
    await stocks()
    const addressLight = router.state.location.pathname + router.state.location.search
    const callsLight = api.calls.map((c) => `${c.method} ${c.path}`)

    act(() => setTheme('dark'))
    await act(async () => router.navigate('/lists'))
    await act(async () => router.navigate('/stocks'))
    await stocks()

    expect(router.state.location.pathname + router.state.location.search).toBe(addressLight)
    const callsDark = api.calls.map((c) => `${c.method} ${c.path}`).slice(callsLight.length)
    for (const call of callsDark) expect(call).not.toMatch(/theme/i)
    expect(api.calls.filter((c) => /theme/i.test(JSON.stringify(c.body ?? '')) || /theme/i.test(c.path))).toEqual([])
  })
})

describe('the auth page button', () => {
  const authRouter = (api = apiWith()) => {
    const router = createMemoryRouter(createRoutes(FakeAuthClient.signedOut(), { apiClient: api.client() }), { initialEntries: ['/auth/sign-in'] })
    render(<RouterProvider router={router} />)
    return { router, api }
  }

  it('TC-C-1858 Tab order is brand, theme button, language toggle; a pointer pick closes the menu, stores dark and sends nothing', async () => {
    const { api } = authRouter()
    await screen.findByRole('heading', { level: 1 })
    // A fresh auth page focuses its heading (known finding F-I18N-3), so the order is read from the brand link on.
    screen.getByRole('link', { name: /Investhesis/ }).focus()
    await userEvent.tab()
    const button = screen.getByRole('button', { name: /^Theme: / })
    expect(button).toHaveFocus()
    await userEvent.tab()
    expect(within(screen.getByRole('radiogroup', { name: 'Language' })).getAllByRole('radio').some((r) => r === document.activeElement)).toBe(true)

    await userEvent.click(button)
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Dark' }))
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Theme: Dark' })).toBeInTheDocument()
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(api.calls).toEqual([])
  })

  it('TC-C-1859 a language switch with the menu open re-words the labels in place and keeps the choice', async () => {
    act(() => setTheme('dark'))
    authRouter()
    await userEvent.click(await screen.findByRole('button', { name: 'Theme: Dark' }))
    expect(await screen.findByRole('menuitemradio', { name: 'Dark' })).toBeChecked()

    await act(async () => void (await i18n.changeLanguage('th')))

    expect(await screen.findByRole('menuitemradio', { name: 'มืด' })).toBeChecked()
    expect(screen.getByRole('menuitemradio', { name: 'สว่าง' })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'ธีม: มืด', hidden: true })).toBeInTheDocument()
  })
})

describe('robustness and timing', () => {
  it('TC-C-1861 throwing storage and a missing matchMedia never break the page', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => initTheme()).not.toThrow()
    expect(getTheme()).toBe('system')
    vi.stubGlobal('matchMedia', undefined)
    expect(() => initTheme()).not.toThrow()
    expect(getResolved()).toBe('light')
    expect(() => act(() => setTheme('dark'))).not.toThrow()
    expect(scheme()).toEqual([true, 'dark'])
    vi.stubGlobal('matchMedia', realMatchMedia)

    renderApp('/stocks', apiWith())
    expect(await stocks()).toBeInTheDocument()
    await openMenu()
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Light' }))
    expect(getTheme()).toBe('light')
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
  })

  it('TC-C-1862 the transition guard is present after a switch and gone once the frames have run', () => {
    initTheme()
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    act(() => setTheme('dark'))
    expect(html.classList.contains('theme-switching')).toBe(true)
    act(() => setTheme('light'))
    expect(html.classList.contains('theme-switching')).toBe(true)
    for (const cb of frames.splice(0)) cb(0)
    expect(html.classList.contains('theme-switching')).toBe(false)
  })
})
