import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { createRoutes } from '@/routers/router'
import { FakeAuthClient, fakeSession } from '@/test/fake-auth-client'
import { renderInThai } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, emptyApi, StubApi } from '@/test/stub-api'
import { getTheme, markThemeUnsaved, readUnsavedTheme, setTheme, THEME_STORAGE_KEY } from './theme'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  vi.mocked(toast.error).mockClear()
  localStorage.clear()
})

const html = document.documentElement
const apiWith = (routes: Record<string, unknown> = {}): StubApi => {
  const api = emptyApi()
  for (const [key, value] of Object.entries(routes)) api.on(key, value)
  return api
}
const openMenu = async (name: RegExp | string = 'Account menu') => userEvent.click(await screen.findByRole('button', { name }))
const patches = (api: StubApi) => api.callsTo('PATCH /settings').map((c) => c.body)

describe('account menu theme row', () => {
  it('TC-U-1830 picking Dark applies it, saves once and keeps the menu open', async () => {
    const api = apiWith({ 'PATCH /settings': { ...DEFAULT_SETTINGS, theme: 'dark' } })
    renderApp('/stocks', api)
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await openMenu()
    const light = screen.getByRole('menuitemradio', { name: 'Light' })
    expect(light).toBeChecked()
    expect(screen.getByRole('group', { name: 'Theme' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
    expect(html.classList.contains('dark')).toBe(true)
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toBeChecked()
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(patches(api)).toEqual([{ theme: 'dark' }])
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
  })

  it('TC-U-1831 picking the current choice sends nothing', async () => {
    const api = apiWith()
    act(() => setTheme('dark'))
    renderApp('/stocks', api)
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await openMenu()
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
    expect(patches(api)).toEqual([])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('TC-U-1832 a failed save keeps the theme and offers Retry', async () => {
    let attempts = 0
    const api = apiWith({
      'PATCH /settings': () => {
        attempts += 1
        if (attempts === 1) throw new ApiError(500, { code: 'internal' })
        return { ...DEFAULT_SETTINGS, theme: 'dark' }
      },
    })
    renderApp('/stocks', api)
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await openMenu()
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    const [text, options] = vi.mocked(toast.error).mock.calls[0] as [string, { action: { label: string; onClick: () => void } }]
    expect(text).toBe("Couldn't save your theme. It applies on this device until you try again.")
    expect(options.action.label).toBe('Retry')
    expect(getTheme()).toBe('dark')
    expect(readUnsavedTheme()).toEqual({ userId: 'user-1', theme: 'dark' })

    await act(async () => options.action.onClick())
    await waitFor(() => expect(api.callsTo('PATCH /settings')).toHaveLength(2))
    expect(readUnsavedTheme()).toBeNull()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })

  it('TC-U-1833 a 401 raises no toast and leaves no mark', async () => {
    const api = apiWith({ 'PATCH /settings': () => { throw new ApiError(401, undefined, 'unauthenticated') } })
    renderApp('/stocks', api)
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await openMenu()
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
    await waitFor(() => expect(api.callsTo('PATCH /settings')).toHaveLength(1))
    await act(async () => {})
    expect(getTheme()).toBe('dark')
    expect(toast.error).not.toHaveBeenCalled()
    expect(readUnsavedTheme()).toBeNull()
  })

  it('TC-U-1840 the menu order is EN, TH, Light, Dark, System, Account, Settings, Sign out', async () => {
    renderApp('/stocks', apiWith())
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await openMenu()
    const names = within(screen.getByRole('menu'))
      .getAllByRole('menuitemradio')
      .concat(within(screen.getByRole('menu')).getAllByRole('menuitem'))
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim())
    expect(names).toEqual(['English', 'ไทย', 'Light', 'Dark', 'System', 'Account', 'Settings', 'Sign out'])
  })
})

describe('saved theme', () => {
  it('TC-U-1834 the saved theme applies once per user from the one settings read', async () => {
    const saved: Record<string, string> = { 'user-1': 'dark', 'user-2': 'light' }
    let current = 'user-1'
    const api = apiWith({ 'GET /settings': () => ({ ...DEFAULT_SETTINGS, theme: saved[current] }) })
    const fake = FakeAuthClient.signedIn()
    const router = createMemoryRouter(createRoutes(fake, { apiClient: api.client() }), { initialEntries: ['/stocks'] })
    render(<RouterProvider router={router} />)
    await waitFor(() => expect(html.classList.contains('dark')).toBe(true))
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    await act(async () => router.navigate('/stocks?q=a'))
    await act(async () => router.navigate('/lists'))
    expect(api.callsTo('GET /settings')).toHaveLength(1)

    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Sign out/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/auth/sign-in'))
    current = 'user-2'
    fake.session = { ...fakeSession('T2', 'b@example.test'), user: { id: 'user-2', email: 'b@example.test' } }
    await act(async () => router.navigate('/stocks'))
    await waitFor(() => expect(html.classList.contains('dark')).toBe(false))
    expect(api.callsTo('GET /settings')).toHaveLength(2)
    expect(patches(api)).toEqual([])
  })

  it.each([
    ['null', () => ({ ...DEFAULT_SETTINGS, theme: null })],
    ['a failed read', () => { throw new ApiError(503, { code: 'db_unavailable' }) }],
  ])('TC-U-1835 %s changes nothing', async (_name, answer) => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    act(() => setTheme('dark'))
    const api = apiWith({ 'GET /settings': answer })
    renderApp('/stocks', api)
    await waitFor(() => expect(api.callsTo('GET /settings')).toHaveLength(1))
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    expect(getTheme()).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(patches(api)).toEqual([])
  })

  it.each([
    ['this user', 'user-1', true],
    ['another user', 'someone-else', false],
  ])('TC-U-1836 an unsaved choice of %s', async (_name, markUser, wins) => {
    act(() => setTheme('dark'))
    markThemeUnsaved({ userId: markUser, theme: 'dark' })
    const api = apiWith({ 'GET /settings': { ...DEFAULT_SETTINGS, theme: 'light' } })
    renderApp('/stocks', api)
    await waitFor(() => expect(api.callsTo('GET /settings')).toHaveLength(1))
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await waitFor(() => expect(getTheme()).toBe(wins ? 'dark' : 'light'))
    if (wins) expect(readUnsavedTheme()).not.toBeNull()
  })
})

describe('auth page theme button', () => {
  it('TC-U-1838 opens, picks and returns focus with the keyboard, sending nothing', async () => {
    const fake = FakeAuthClient.signedOut()
    const api = apiWith()
    const router = createMemoryRouter(createRoutes(fake, { apiClient: api.client() }), { initialEntries: ['/auth/sign-in'] })
    render(<RouterProvider router={router} />)
    await screen.findByRole('heading', { level: 1, name: 'Sign in to your account' })
    const button = screen.getByRole('button', { name: 'Theme: Light' })
    button.focus()
    await userEvent.keyboard('{Enter}')
    await screen.findByRole('menu')
    await userEvent.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(html.classList.contains('dark')).toBe(true)
    const after = screen.getByRole('button', { name: 'Theme: Dark' })
    await waitFor(() => expect(after).toHaveFocus())
    expect(api.calls).toEqual([])
    expect(patches(api)).toEqual([])
  })

  it('TC-U-1839 is worded in Thai in the account menu and on the auth page', async () => {
    const api = apiWith()
    await renderInThai(<div />)
    const fake = FakeAuthClient.signedOut()
    const router = createMemoryRouter(createRoutes(fake, { apiClient: api.client() }), { initialEntries: ['/auth/sign-in'] })
    const { unmount } = render(<RouterProvider router={router} />)
    const button = await screen.findByRole('button', { name: 'ธีม: สว่าง' })
    await userEvent.click(button)
    expect(await screen.findByRole('menuitemradio', { name: 'สว่าง' })).toBeChecked()
    expect(screen.getByRole('menuitemradio', { name: 'มืด' })).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'ตามระบบ' })).toBeInTheDocument()
    unmount()

    renderApp('/stocks', apiWith())
    await userEvent.click(await screen.findByRole('button', { name: 'เมนูบัญชี' }))
    expect(await screen.findByRole('group', { name: 'ธีม' })).toBeInTheDocument()
  })
})

describe('language sync after the rename', () => {
  it('TC-U-1837 createAccountPreferencesSync keeps the language rules: saved value applied once, a null or failed read changes nothing, a failed-save mark of this user wins', async () => {
    const { createAccountPreferencesSync } = await import('@/lib/sync-account-preferences')
    const { i18n } = await import('@/i18n/i18n')
    const { markLanguageUnsaved, readUnsavedLanguage, readStoredLanguage } = await import('@/i18n/language')
    const get = vi.fn(async (_: string) => ({ ...DEFAULT_SETTINGS, language: 'th' as string | null }))
    const patch = vi.fn()
    const api = { get, patch } as never

    await createAccountPreferencesSync().sync(api, 'u1')
    expect(i18n.language).toBe('th')
    expect(readStoredLanguage()).toBe('th')
    expect(get).toHaveBeenCalledTimes(1)

    await i18n.changeLanguage('en')
    get.mockResolvedValueOnce({ ...DEFAULT_SETTINGS, language: null })
    await createAccountPreferencesSync().sync(api, 'u2')
    expect(i18n.language).toBe('en')
    get.mockRejectedValueOnce(new Error('down'))
    await createAccountPreferencesSync().sync(api, 'u3')
    expect(i18n.language).toBe('en')

    localStorage.setItem('investhesis.language', 'en')
    markLanguageUnsaved({ userId: 'u4', language: 'en' })
    await createAccountPreferencesSync().sync(api, 'u4')
    expect(i18n.language).toBe('en')
    expect(readUnsavedLanguage()).not.toBeNull()
    expect(patch).not.toHaveBeenCalled()
  })
})
