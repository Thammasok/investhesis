import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { FakeAuthClient, fakeSession } from '@/test/fake-auth-client'
import { makeStock } from '@/test/stock-fixtures'
import { deferred, StubApi } from '@/test/stub-api'
import { apiWith, breadcrumb, openAccountMenu, pickInMenu, renderRoutes, settingsOf } from './cases-helpers'
import { initI18n, i18n, resources } from './i18n'

const th = resources.th
import { detectLanguage, LANGUAGE_STORAGE_KEY } from './language'
import { useLanguage } from './use-language'
import { renderApp } from '@/test/render-app'

// TC-C-1000..1014, 1016 (i18n v2.0 T-008): the switch, the saved language and detection from the screen's side.
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  for (const fn of [toast, toast.success, toast.error]) vi.mocked(fn).mockClear()
  localStorage.clear()
})

const five = () => ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'].map((ticker) => makeStock({ ticker }))
const stocksApi = (extra: Record<string, unknown> = {}) => apiWith({ 'GET /stocks': { items: five() }, ...extra })
const heading = (name: string) => screen.findByRole('heading', { level: 1, name })

describe('the account menu', () => {
  it('TC-C-1000 holds a Language row with a two-button group (EN, TH), named English then ไทย, above Account and Sign out', async () => {
    renderApp('/stocks', apiWith())
    await heading('Stocks')

    await openAccountMenu()

    const group = await screen.findByRole('group', { name: 'Language' }).catch(() => screen.findByRole('menuitemradio', { name: 'English' }).then((r) => r.parentElement as HTMLElement))
    const radios = within(group).getAllByRole('menuitemradio')
    expect(radios.map((r) => r.textContent)).toEqual(['EN', 'TH'])
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(['English', 'ไทย'])
    expect(radios[0]).toBeChecked()
    expect(radios[1]).not.toBeChecked()
    expect(radios.map((r) => r.getAttribute('lang'))).toEqual(['en', 'th'])
    expect(group).toHaveAccessibleName('Language')
    const account = screen.getByRole('menuitem', { name: 'Account' })
    const signOut = screen.getByRole('menuitem', { name: 'Sign out' })
    expect(radios[1]?.compareDocumentPosition(account) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(account.compareDocumentPosition(signOut)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('TC-C-1001 picking ไทย rewords the page at once, keeps the address and the nodes, checks ไทย and refocuses the button', async () => {
    const api = stocksApi()
    const { router } = renderApp('/stocks', api)
    await heading('Stocks')
    const table = await screen.findByRole('table')
    const before = router.state.location.key

    await pickInMenu('ไทย')

    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('หุ้น')
    expect(screen.getByRole('navigation', { name: 'เมนูหลัก' })).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader', { name: /ตลาด/ }).length).toBeGreaterThan(0)
    const button = screen.getByRole('button', { name: 'เมนูบัญชี' })
    await waitFor(() => expect(button).toHaveFocus())
    expect(router.state.location.key).toBe(before)
    expect(window.location.pathname).toBe('/')
    expect(screen.getByRole('table')).toBe(table)
    await userEvent.click(button)
    expect(await screen.findByRole('group', { name: 'ภาษา' }).catch(() => screen.getByRole('menuitemradio', { name: 'ไทย' }))).toBeTruthy()
    expect(screen.getByRole('menuitemradio', { name: 'ไทย' })).toBeChecked()
  })

  it('TC-C-1002 th then en returns to the original text with exactly two PATCH requests and no read', async () => {
    const api = stocksApi()
    renderApp('/stocks', api)
    await heading('Stocks')
    const textBefore = document.body.textContent
    const callsBefore = api.calls.length

    await pickInMenu('ไทย')
    await waitFor(() => expect(document.documentElement.lang).toBe('th'))
    await pickInMenu('English')
    await waitFor(() => expect(document.documentElement.lang).toBe('en'))

    await waitFor(() => expect(document.body.textContent).toBe(textBefore))
    expect(api.calls.slice(callsBefore).map((c) => `${c.method} ${c.path} ${JSON.stringify(c.body)}`)).toEqual([
      'PATCH /settings {"language":"th"}',
      'PATCH /settings {"language":"en"}',
    ])
  })

  it('TC-C-1003 picking the current language in the menu or on an auth page sends nothing and keeps the toggle pressed', async () => {
    const api = stocksApi()
    renderApp('/stocks', api)
    await heading('Stocks')
    const callsBefore = api.calls.length
    await pickInMenu('English')
    expect(api.calls.length).toBe(callsBefore)
    expect(toast).not.toHaveBeenCalled()
    document.body.innerHTML = ''

    const auth = new StubApi()
    renderRoutes('/auth/sign-in', auth)
    const group = await screen.findByRole('radiogroup', { name: 'Language' })
    await userEvent.click(within(group).getByRole('radio', { name: 'English' }))

    expect(within(group).getByRole('radio', { name: 'English' })).toBeChecked()
    expect(within(group).getAllByRole('radio').filter((r) => (r as HTMLInputElement).checked || r.getAttribute('aria-checked') === 'true')).toHaveLength(1)
    expect(auth.calls).toEqual([])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('TC-C-1004 th, en, th with the first save held: Thai on screen, last body th, a late success changes nothing', async () => {
    const first = deferred<unknown>()
    let n = 0
    const api = stocksApi({
      'PATCH /settings': (request: { body: unknown }) => {
        n += 1
        return n === 1 ? first.promise : settingsOf((request.body as { language: string }).language)
      },
    })
    renderApp('/stocks', api)
    await heading('Stocks')

    await pickInMenu('ไทย')
    await pickInMenu('English')
    await pickInMenu('ไทย')
    await waitFor(() => expect(api.callsTo('PATCH /settings')).toHaveLength(3))
    await act(async () => first.resolve(settingsOf('th')))

    expect(document.documentElement.lang).toBe('th')
    expect(breadcrumb()).toHaveTextContent('หุ้น')
    expect(api.callsTo('PATCH /settings').at(-1)?.body).toEqual({ language: 'th' })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('TC-C-1005 typed ticker, name and a select value survive the switch, and no error appears', async () => {
    let set: ((lng: 'en' | 'th') => void) | undefined
    function Harness() {
      set = useLanguage().setLanguage
      return null
    }
    renderApp('/stocks/new', apiWith({ 'GET /stocks': { items: [] } }))
    render(<Harness />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('radio', { name: 'TH' }))
    await user.type(screen.getByRole('textbox', { name: /^Ticker/ }), 'PTT')
    await user.type(screen.getByRole('textbox', { name: /^Company name/ }), 'ปตท.')
    await user.click(screen.getByRole('combobox', { name: /^Exchange/ }))
    await user.click(await screen.findByRole('option', { name: 'SET' }))

    await act(async () => set?.('th'))

    await waitFor(() => expect(screen.getByRole('button', { name: th.stocks.form.saveStock })).toBeInTheDocument())
    expect(screen.getByRole('textbox', { name: new RegExp(`^${th.stocks.fields.ticker}`) })).toHaveValue('PTT')
    expect(screen.getByRole('textbox', { name: new RegExp(`^${th.stocks.fields.name}`) })).toHaveValue('ปตท.')
    expect(screen.getByRole('combobox', { name: new RegExp(`^${th.stocks.fields.exchange}`) })).toHaveTextContent('SET')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('TC-C-1006 a failed save keeps Thai, each failure raises the Thai toast, Retry resends the same body, success is silent', async () => {
    const outcomes = [new ApiError(0, undefined, 'network_error'), new ApiError(500, { code: 'internal' }), 'ok'] as const
    let n = 0
    const api = stocksApi({
      'PATCH /settings': () => {
        const o = outcomes[Math.min(n++, 2)]
        if (o instanceof ApiError) throw o
        return settingsOf('th')
      },
    })
    renderApp('/stocks', api)
    await heading('Stocks')

    await pickInMenu('ไทย')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    const retry = () => (vi.mocked(toast.error).mock.calls.at(-1) as unknown as [string, { action: { label: string; onClick: () => void } }])
    expect(retry()[0]).toBe('บันทึกภาษาไม่สำเร็จ ภาษานี้จะใช้บนอุปกรณ์นี้จนกว่าจะลองอีกครั้ง')
    expect(retry()[1].action.label).toBe('ลองอีกครั้ง')
    await act(async () => retry()[1].action.onClick())
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
    await act(async () => retry()[1].action.onClick())
    await waitFor(() => expect(api.callsTo('PATCH /settings')).toHaveLength(3))

    expect(toast.error).toHaveBeenCalledTimes(2)
    expect(api.callsTo('PATCH /settings').map((c) => c.body)).toEqual(Array(3).fill({ language: 'th' }))
    expect(breadcrumb()).toHaveTextContent('หุ้น')
  })

  it('TC-C-1006 the toast reads in the language after the switch: Thai copy for th, English copy for en, nothing for a 401', async () => {
    const failing = stocksApi({ 'PATCH /settings': () => { throw new ApiError(503, { code: 'db_unavailable' }) } })
    renderApp('/stocks', failing)
    await heading('Stocks')
    await pickInMenu('ไทย')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    await pickInMenu('English')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
    expect(vi.mocked(toast.error).mock.calls[1]?.[0]).toBe("Couldn't save your language. It applies on this device until you try again.")
    document.body.innerHTML = ''
    vi.mocked(toast.error).mockClear()

    const denied = stocksApi({ 'PATCH /settings': () => { throw new ApiError(401, undefined, 'unauthenticated') } })
    renderApp('/stocks', denied)
    await heading('Stocks')
    await pickInMenu('ไทย')
    await waitFor(() => expect(denied.callsTo('PATCH /settings')).toHaveLength(1))
    await act(async () => {})
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe('detection and the saved language', () => {
  const rows: [string, string | null, string[], 'th' | 'en'][] = [
    ['stored th, browser en', 'th', ['en'], 'th'],
    ['stored en, browser th', 'en', ['th'], 'en'],
    ['stored fr, browser th', 'fr', ['th'], 'th'],
    ['stored TH, browser en', 'TH', ['en'], 'en'],
    ['absent, th-TH then en', null, ['th-TH', 'en'], 'th'],
    ['absent, en-US then th', null, ['en-US', 'th'], 'en'],
    ['absent, th', null, ['th'], 'th'],
    ['absent, fr', null, ['fr'], 'en'],
    ['absent, none', null, [], 'en'],
  ]
  it.each(rows)('TC-C-1007 %s shows %s on the first render of the sign-in page', async (_name, stored, languages, expected) => {
    const lng = detectLanguage({ stored, languages })
    await initI18n(lng)
    document.documentElement.lang = lng

    renderRoutes('/auth/sign-in', new StubApi())

    const title = expected === 'th' ? th.auth.signIn.title : 'Sign in to your account'
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe(expected)
    expect(i18n.language).toBe(expected)
  })

  it('TC-C-1008 the account language wins after sign-in, is read once, and sign-out clears the memo', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en')
    const api = stocksApi({ 'GET /settings': settingsOf('th') })
    const fake = FakeAuthClient.signedOut()
    const { router } = renderRoutes('/auth/sign-in', api, fake)
    const signIn = async (heading: string) => {
      await userEvent.type(await screen.findByLabelText(heading === 'th' ? 'อีเมล' : 'Email'), 'a@example.test')
      await userEvent.type(screen.getByLabelText(heading === 'th' ? 'รหัสผ่าน' : 'Password'), 'Abc12345')
      await userEvent.click(screen.getByRole('button', { name: heading === 'th' ? th.auth.signIn.submit : 'Sign in' }))
    }

    await signIn('en')
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('th')
    for (const path of ['/lists', '/import-export', '/stocks']) await act(async () => router.navigate(path))
    await openAccountMenu()
    await userEvent.keyboard('{Escape}')
    expect(api.callsTo('GET /settings')).toHaveLength(1)

    await userEvent.click(screen.getByRole('button', { name: 'เมนูบัญชี' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /ออกจากระบบ/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/auth/sign-in'))
    expect(await screen.findByRole('heading', { level: 1, name: th.auth.signIn.title })).toBeInTheDocument()
    await signIn('th')
    await waitFor(() => expect(api.callsTo('GET /settings')).toHaveLength(2))
  })

  it('TC-C-1009 an account with no saved language keeps the screen language and writes nothing until the investor switches', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'th')
    await act(async () => void (await i18n.changeLanguage('th')))
    const api = stocksApi({ 'GET /settings': settingsOf(null) })
    renderApp('/stocks', api)
    await waitFor(() => expect(api.callsTo('GET /settings')).toHaveLength(1))
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    expect(api.callsTo('PATCH /settings')).toEqual([])

    await pickInMenu('English')

    await waitFor(() => expect(api.callsTo('PATCH /settings').map((c) => c.body)).toEqual([{ language: 'en' }]))
  })

  it('TC-C-1010 a settings read that fails with 500 and then a network error opens the area in the stored language with no toast, and is tried again at the next sign-in', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'th')
    await act(async () => void (await i18n.changeLanguage('th')))
    let n = 0
    const api = stocksApi({
      'GET /settings': () => {
        throw n++ === 0 ? new ApiError(500, { code: 'internal' }) : new ApiError(0, undefined, 'network_error')
      },
    })
    const fake = FakeAuthClient.signedIn()
    const { router } = renderRoutes('/stocks', api, fake)
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    expect(toast.error).not.toHaveBeenCalled()
    expect(screen.queryByRole('heading', { name: 'เกิดข้อผิดพลาด' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'เมนูบัญชี' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /ออกจากระบบ/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/auth/sign-in'))
    fake.session = fakeSession()
    await act(async () => router.navigate('/stocks'))

    await waitFor(() => expect(api.callsTo('GET /settings')).toHaveLength(2))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('TC-C-1012 storage that throws never reaches the user: the switch works for the session and nothing is persisted', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    const lng = detectLanguage({ stored: null, languages: ['en'] })
    await initI18n(lng)
    const api = stocksApi()
    const fake = FakeAuthClient.signedOut()
    const { router } = renderRoutes('/auth/sign-in', api, fake)
    const group = await screen.findByRole('radiogroup', { name: 'Language' })

    await userEvent.click(within(group).getByRole('radio', { name: 'ไทย' }))
    await waitFor(() => expect(document.documentElement.lang).toBe('th'))
    fake.session = fakeSession()
    await act(async () => router.navigate('/stocks'))
    await waitFor(() => expect(breadcrumb()).toHaveTextContent('หุ้น'))
    await pickInMenu('English')

    await waitFor(() => expect(document.documentElement.lang).toBe('en'))
    expect(setItem).toHaveBeenCalled()
    expect(screen.queryByText(/Error|เกิดข้อผิดพลาด/)).not.toBeInTheDocument()
    vi.restoreAllMocks()
  })
})

describe('the auth pages', () => {
  const paths = ['/auth/sign-in', '/auth/forgot-password', '/auth/check-email', '/auth/link-expired', '/auth/reset-password?x=1', '/auth/nowhere']
  it.each(paths)('TC-C-1013 %s has one Language toggle of two radios before the form', async (path) => {
    renderRoutes(path, new StubApi())

    const group = await screen.findByRole('radiogroup', { name: /^(Language|ภาษา)$/ })

    const radios = within(group).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(['English', 'ไทย'])
    expect(radios.map((r) => r.getAttribute('lang'))).toEqual(['en', 'th'])
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1)
    const main = document.querySelector('main') as HTMLElement
    expect(group.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The toggle sits in a wrapper beside the theme button (ui-theme), inside the brand's row.
    expect(group.parentElement?.parentElement).toContainElement(screen.getByRole('link', { name: /Investhesis/ }))
  })

  it('TC-C-1014 pressing ไทย rewords the sign-in page, keeps the typed email and masked password, calls nothing and stores the choice', async () => {
    const api = new StubApi()
    const fake = FakeAuthClient.signedOut()
    renderRoutes('/auth/sign-in', api, fake)
    await userEvent.type(await screen.findByLabelText('Email'), 'a@example.test')
    await userEvent.type(screen.getByLabelText('Password'), 'Abc12345')

    await userEvent.click(within(screen.getByRole('radiogroup')).getByRole('radio', { name: 'ไทย' }))

    await waitFor(() => expect(screen.getByRole('button', { name: th.auth.signIn.submit })).toBeInTheDocument())
    expect(screen.getByLabelText('อีเมล')).toHaveValue('a@example.test')
    expect(screen.getByLabelText('รหัสผ่าน')).toHaveValue('Abc12345')
    expect(screen.getByLabelText('รหัสผ่าน')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('link', { name: th.auth.signIn.forgot })).toBeInTheDocument()
    expect(screen.getByText(th.auth.layout.sub)).toBeInTheDocument()
    expect(api.calls).toEqual([])
    expect(fake.calls.signIn).toBe(0)
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('th')
  })
})

describe('the document', () => {
  const pages: [string, RegExp][] = [
    ['/stocks', /^Stocks · Investhesis$|^หุ้น · Investhesis$/],
    ['/lists', /^Lists · Investhesis$|^รายการ · Investhesis$/],
    ['/concentration', /Concentration|ความกระจุกตัว|การกระจุกตัว/],
    ['/chains', /Value chains|ห่วงโซ่คุณค่า/],
    ['/import-export', /Import|นำเข้า/],
    ['/stocks/s-AAA', /AAA · Investhesis/],
    ['/lists/core', /Dividend · Investhesis/],
  ]
  it.each(pages)('TC-C-1016 %s keeps html lang and the tab title in step with a switch', async (path, title) => {
    const stock = makeStock({ ticker: 'AAA' })
    const api = apiWith({
      'GET /stocks': { items: [stock] },
      'GET /lists': { items: [{ id: 'core', name: 'Dividend', stockCount: 1, createdAt: '', updatedAt: '' }] },
      'GET /lists/core': { id: 'core', name: 'Dividend', stockCount: 1, createdAt: '', updatedAt: '' },
      'GET /stocks/s-AAA': stock,
      'GET /stocks/s-AAA/theses': { items: [] },
    })
    const { router } = renderApp(path, api)
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(document.title).toMatch(title))
    const location = router.state.location.key
    const titleEn = document.title

    await pickInMenu('ไทย')
    await waitFor(() => expect(document.documentElement.lang).toBe('th'))
    const named = path.startsWith('/stocks/') || path.startsWith('/lists/')
    if (!named) await waitFor(() => expect(document.title).not.toBe(titleEn))
    const titleTh = document.title
    await pickInMenu('English')
    await waitFor(() => expect(document.documentElement.lang).toBe('en'))
    await waitFor(() => expect(document.title).toBe(titleEn))

    expect(titleTh).toMatch(title)
    expect(titleTh === titleEn).toBe(named)
    expect(router.state.location.key).toBe(location)
    if (path === '/stocks/s-AAA') expect([titleEn, titleTh].every((t) => t.includes('AAA'))).toBe(true)
  })
})

describe('switching with things open', () => {
  it('TC-C-1001 the Filters sheet stays open with its ticks and the address when the language switches', async () => {
    const stocks = [makeStock({ ticker: 'XOM', gicsSector: 'Energy' }), makeStock({ ticker: 'NEE', gicsSector: 'Utilities' })]
    const api = apiWith({ 'GET /stocks': { items: stocks } })
    const { router } = renderApp('/stocks?gicsSector=Energy', api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Filters/ }))
    const sheet = await screen.findByRole('dialog')
    const search = router.state.location.search

    await act(async () => void (await i18n.changeLanguage('th')))

    expect(screen.getByRole('dialog')).toBe(sheet)
    expect(router.state.location.search).toBe(search)
    expect(await screen.findByRole('checkbox', { name: 'พลังงาน, 1 หุ้น' })).toBeChecked()
  })
})
