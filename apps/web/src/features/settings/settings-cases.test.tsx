import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, emptyApi, type StubApi } from '@/test/stub-api'
import { THEME_STORAGE_KEY } from '@/theme/theme'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => localStorage.clear())

const settingsNav = () => screen.getByRole('navigation', { name: 'Settings' })
const h1 = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name }, { timeout: 8000 })
const patches = (api: StubApi) => api.callsTo('PATCH /settings').map((c) => c.body)

describe('Settings area', () => {
  it('TC-C-3501 /settings opens Account, with the left menu marking it current', async () => {
    const { router } = renderApp('/settings', emptyApi())
    expect(await h1('Account')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/settings/account')
    const links = within(settingsNav()).getAllByRole('link')
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Account', '/settings/account'],
      ['Preferences', '/settings/preferences'],
      ['AI providers', '/settings/ai'],
    ])
    expect(within(settingsNav()).getByRole('link', { name: 'Account' })).toHaveAttribute('aria-current', 'page')
    expect(within(settingsNav()).getByRole('link', { name: 'Preferences' })).not.toHaveAttribute('aria-current')
    expect(within(screen.getByRole('navigation', { name: 'breadcrumb' })).getByText('Settings')).toBeInTheDocument()
  })

  it('TC-C-3502 the old /account address redirects to /settings/account', async () => {
    const { router } = renderApp('/account', emptyApi())
    expect(await h1('Account')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/settings/account')
  })

  it('TC-C-3503 the menu moves between the three pages', async () => {
    const { router } = renderApp('/settings/account', emptyApi())
    await h1('Account')
    await userEvent.click(within(settingsNav()).getByRole('link', { name: 'Preferences' }))
    expect(await h1('Preferences')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/settings/preferences')
    expect(within(settingsNav()).getByRole('link', { name: 'Preferences' })).toHaveAttribute('aria-current', 'page')
    await userEvent.click(within(settingsNav()).getByRole('link', { name: 'AI providers' }))
    expect(await h1('AI providers')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/settings/ai')
  })

  it('TC-C-3504 Preferences switches the theme and saves it once', async () => {
    const api = emptyApi()
    api.on('PATCH /settings', { ...DEFAULT_SETTINGS, theme: 'dark' })
    renderApp('/settings/preferences', api)
    await h1('Preferences')
    const theme = screen.getByRole('radiogroup', { name: 'Theme' })
    expect(within(theme).getByRole('radio', { name: 'Light' })).toBeChecked()
    await userEvent.click(within(theme).getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    await waitFor(() => expect(patches(api)).toEqual([{ theme: 'dark' }]))
  })

  it('TC-C-3505 Preferences switches the language and saves it once', async () => {
    const api = emptyApi()
    api.on('PATCH /settings', { ...DEFAULT_SETTINGS, language: 'th' })
    renderApp('/settings/preferences', api)
    await h1('Preferences')
    await userEvent.click(within(screen.getByRole('radiogroup', { name: 'Language' })).getByRole('radio', { name: 'ไทย' }))
    expect(await h1('การกำหนดค่า')).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'การตั้งค่า' })).getByRole('link', { name: 'ผู้ให้บริการ AI' })).toBeInTheDocument()
    await waitFor(() => expect(patches(api)).toEqual([{ language: 'th' }]))
  })
})
