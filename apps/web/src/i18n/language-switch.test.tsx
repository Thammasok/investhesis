import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { createRoutes } from '@/routers/router'
import { FakeAuthClient, fakeSession } from '@/test/fake-auth-client'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, emptyApi, StubApi } from '@/test/stub-api'
import { LANGUAGE_STORAGE_KEY } from './language'
import { useLanguage } from './use-language'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
  localStorage.clear()
})

// Found by its slot: the landmark's own name is translated too.
const breadcrumb = () => document.querySelector('[data-slot="breadcrumb"]') as HTMLElement

function apiWith(routes: Record<string, unknown> = {}) {
  const api = emptyApi()
  for (const [key, value] of Object.entries(routes)) api.on(key, value)
  return api
}

async function pickInMenu(name: string) {
  await userEvent.click(await screen.findByRole('button', { name: /Account menu|เมนูบัญชี/ }))
  await userEvent.click(await screen.findByRole('menuitemradio', { name }))
}

describe('account menu language switch', () => {
  it('TC-U-1020 picking Thai changes the page, saves once and returns focus to the menu button', async () => {
    const api = apiWith({ 'PATCH /settings': { ...DEFAULT_SETTINGS, language: 'th' } })
    renderApp('/stocks', api)
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })

    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(screen.getByRole('menuitemradio', { name: 'English' })).toBeChecked()
    expect(screen.getByRole('menuitemradio', { name: 'English' })).toHaveAttribute('lang', 'en')
    expect(screen.getByRole('menuitemradio', { name: 'ไทย' })).toHaveAttribute('lang', 'th')
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'ไทย' }))

    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    expect(document.documentElement.lang).toBe('th')
    expect(api.callsTo('PATCH /settings').map((c) => c.body)).toEqual([{ language: 'th' }])
    const button = screen.getByRole('button', { name: 'เมนูบัญชี' })
    await waitFor(() => expect(button).toHaveFocus())
  })

  it('TC-U-1021 picking the current language sends nothing', async () => {
    const api = apiWith()
    renderApp('/stocks', api)
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await pickInMenu('English')
    expect(api.callsTo('PATCH /settings')).toEqual([])
    expect(document.documentElement.lang).toBe('en')
  })

  it('TC-U-1022 a failed save keeps the language and offers Retry', async () => {
    let attempts = 0
    const api = apiWith({
      'PATCH /settings': () => {
        attempts += 1
        if (attempts === 1) throw new ApiError(503, { code: 'db_unavailable' })
        return { ...DEFAULT_SETTINGS, language: 'th' }
      },
    })
    renderApp('/stocks', api)
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await pickInMenu('ไทย')

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    const [text, options] = vi.mocked(toast.error).mock.calls[0] as [string, { action: { label: string; onClick: () => void } }]
    expect(text).toBe('บันทึกภาษาไม่สำเร็จ ภาษานี้จะใช้บนอุปกรณ์นี้จนกว่าจะลองอีกครั้ง')
    expect(options.action.label).toBe('ลองอีกครั้ง')
    expect(breadcrumb()).toHaveTextContent('หุ้น')

    await act(async () => options.action.onClick())
    await waitFor(() => expect(api.callsTo('PATCH /settings')).toHaveLength(2))
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(document.documentElement.lang).toBe('th')
  })

  it('TC-U-1022b a 401 raises no toast (the session-ended path takes over)', async () => {
    const api = apiWith({ 'PATCH /settings': () => { throw new ApiError(401, undefined, 'unauthenticated') } })
    renderApp('/stocks', api)
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await pickInMenu('ไทย')
    await waitFor(() => expect(api.callsTo('PATCH /settings')).toHaveLength(1))
    await act(async () => {})
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe('saved language', () => {
  it('TC-U-1023 the saved language applies once, then filters and submits send no /settings read', async () => {
    const api = apiWith({
      'GET /settings': { ...DEFAULT_SETTINGS, language: 'th' },
      'POST /lists': { id: 'n1', name: 'X', stockCount: 0 },
    })
    const { router } = renderApp('/stocks', api)
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('th')
    expect(document.documentElement.lang).toBe('th')

    await act(async () => router.navigate('/stocks?q=a'))
    await act(async () => router.navigate('/lists'))
    const formData = new FormData()
    formData.set('intent', 'create')
    formData.set('name', 'X')
    await act(async () => router.navigate('/lists?index', { formMethod: 'post', formData }))
    await waitFor(() => expect(api.callsTo('POST /lists')).toHaveLength(1))
    await act(async () => router.navigate('/stocks'))
    expect(api.callsTo('GET /settings')).toHaveLength(1)
  })

  it('TC-U-1024 no saved language keeps the current one and writes nothing', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'th')
    await act(async () => {
      await import('@/i18n/i18n').then((m) => m.i18n.changeLanguage('th'))
    })
    const api = apiWith({ 'GET /settings': { ...DEFAULT_SETTINGS, language: null } })
    renderApp('/stocks', api)
    await waitFor(() => expect(api.callsTo('GET /settings')).toHaveLength(1))
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    expect(api.callsTo('PATCH /settings')).toEqual([])
  })

  it('TC-U-1025 a failed settings read never blocks the area', async () => {
    const api = apiWith({ 'GET /settings': () => { throw new ApiError(500, { code: 'internal' }) } })
    renderApp('/stocks', api)
    expect(await screen.findByRole('heading', { level: 1, name: 'Stocks' })).toBeInTheDocument()
    expect(toast.error).not.toHaveBeenCalled()
    expect(document.documentElement.lang).toBe('en')
  })

  it('TC-U-1028 a different user in the same tab is read again; the same user after sign-out too', async () => {
    const saved: Record<string, string | null> = { 'user-1': 'th', 'user-2': 'en' }
    let current = 'user-1'
    const api = apiWith({ 'GET /settings': () => ({ ...DEFAULT_SETTINGS, language: saved[current] }) })
    const fake = FakeAuthClient.signedIn()
    const router = createMemoryRouter(createRoutes(fake, { apiClient: api.client() }), { initialEntries: ['/stocks'] })
    render(<RouterProvider router={router} />)
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))

    await userEvent.click(screen.getByRole('button', { name: 'เมนูบัญชี' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /ออกจากระบบ/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/auth/sign-in'))

    current = 'user-2'
    fake.session = { ...fakeSession('T2', 'b@example.test'), user: { id: 'user-2', email: 'b@example.test' } }
    await act(async () => router.navigate('/stocks'))
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('Stocks'))
    expect(api.callsTo('GET /settings')).toHaveLength(2)
    expect(document.documentElement.lang).toBe('en')
  })

  it('TC-C-1011 a second user with no saved language keeps the screen language and writes nothing', async () => {
    const saved: Record<string, string | null> = { 'user-1': 'th', 'user-2': null }
    let current = 'user-1'
    const api = apiWith({ 'GET /settings': () => ({ ...DEFAULT_SETTINGS, language: saved[current] }) })
    const fake = FakeAuthClient.signedIn()
    const router = createMemoryRouter(createRoutes(fake, { apiClient: api.client() }), { initialEntries: ['/stocks'] })
    render(<RouterProvider router={router} />)
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    await userEvent.click(screen.getByRole('button', { name: 'เมนูบัญชี' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /ออกจากระบบ/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/auth/sign-in'))

    current = 'user-2'
    fake.session = { ...fakeSession('T2', 'b@example.test'), user: { id: 'user-2', email: 'b@example.test' } }
    await act(async () => router.navigate('/stocks'))
    await waitFor(() => expect(api.callsTo('GET /settings')).toHaveLength(2))
    expect(breadcrumb()).toHaveTextContent('หุ้น')
    expect(api.callsTo('PATCH /settings')).toEqual([])
  })

  it('a reload after a failed save keeps the browser language; the account stays unchanged until a retry succeeds', async () => {
    let failing = true
    let accountLanguage: string | null = 'en'
    const api = apiWith({
      'GET /settings': () => ({ ...DEFAULT_SETTINGS, language: accountLanguage }),
      'PATCH /settings': (request: { body: unknown }) => {
        if (failing) throw new ApiError(503, { code: 'db_unavailable' })
        accountLanguage = (request.body as { language: string }).language
        return { ...DEFAULT_SETTINGS, language: accountLanguage }
      },
    })
    const first = renderApp('/stocks', api)
    await screen.findByRole('heading', { level: 1, name: 'Stocks' })
    await pickInMenu('ไทย')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    first.unmount()

    // Reload: the account still says en, the browser says th, and th stays.
    renderApp('/stocks', api)
    await waitFor(() => expect(api.callsTo('GET /settings')).toHaveLength(2))
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    expect(accountLanguage).toBe('en')
    expect(api.callsTo('PATCH /settings')).toHaveLength(1)

    // A retry that succeeds clears the unsaved mark, so the account wins again afterwards.
    failing = false
    const [, options] = vi.mocked(toast.error).mock.calls[0] as unknown as [string, { action: { onClick: () => void } }]
    await act(async () => options.action.onClick())
    await waitFor(() => expect(accountLanguage).toBe('th'))
  })
})

describe('auth page toggle', () => {
  it('TC-U-1026 switches without the API and keeps typed values', async () => {
    const api = new StubApi()
    const fake = FakeAuthClient.signedOut()
    const router = createMemoryRouter(createRoutes(fake, { apiClient: api.client() }), { initialEntries: ['/auth/sign-in'] })
    render(<RouterProvider router={router} />)
    await userEvent.type(await screen.findByLabelText('Email'), 'a@example.test')

    const group = screen.getByRole('radiogroup', { name: 'Language' })
    expect(within(group).getByRole('radio', { name: 'ไทย' })).toHaveAttribute('lang', 'th')
    await userEvent.click(within(group).getByRole('radio', { name: 'ไทย' }))
    await waitFor(() => expect(document.documentElement.lang).toBe('th'))
    expect(screen.getByLabelText('อีเมล')).toHaveValue('a@example.test')

    const thGroup = screen.getByRole('radiogroup', { name: 'ภาษา' })
    await userEvent.click(within(thGroup).getByRole('radio', { name: 'ไทย' }))
    expect(within(thGroup).getByRole('radio', { name: 'ไทย' })).toBeChecked()
    expect(document.documentElement.lang).toBe('th')
    expect(api.calls).toEqual([])
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('th')
  })
})

describe('switching in place', () => {
  it('TC-U-1027 keeps an open dialog and its input', async () => {
    let set: ((lng: 'en' | 'th') => void) | undefined
    function Harness() {
      set = useLanguage().setLanguage
      return null
    }
    renderApp('/lists', apiWith())
    render(<Harness />)
    await userEvent.click((await screen.findAllByRole('button', { name: /New list/ }))[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog', { name: 'New list' })
    await userEvent.type(within(dialog).getByRole('textbox'), 'Dividend')

    await act(async () => set?.('th'))
    await waitFor(() => expect(document.documentElement.lang).toBe('th'))
    const open = screen.getByRole('dialog')
    expect(open).toBe(dialog)
    expect(within(open).getByRole('textbox')).toHaveValue('Dividend')
  })
})
