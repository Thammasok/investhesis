import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { deferred } from '@/test/stub-api'
import { aiA, aiServer, apiCalls, conn, KEY, open } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const card = (name: string | RegExp) => screen.getByRole('region', { name })
const CLAUDE = 'Claude · Anthropic'
const GEMINI = 'Gemini · Google'

beforeEach(() => vi.clearAllMocks())

describe('AI providers page', () => {
  it('TC-U-2913: a card for each state, in order', async () => {
    await open(aiServer())
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings).toEqual([CLAUDE, 'OpenAI', GEMINI])
    const claude = within(card(CLAUDE))
    expect(claude.getByText('Active')).toBeInTheDocument()
    expect(claude.getByText('Connected')).toBeInTheDocument()
    expect(claude.getByText('•••• 1a2b')).toBeInTheDocument()
    expect(claude.getByText('Claude Sonnet 5.5')).toBeInTheDocument()
    const openai = within(card('OpenAI'))
    expect(openai.getByText('Key refused')).toBeInTheDocument()
    expect(openai.getByText('Needs attention', { exact: false })).toBeInTheDocument()
    expect(openai.getByText('my-gpt:v1')).toBeInTheDocument()
    expect(openai.getByText('(custom id)')).toBeInTheDocument()
    expect(openai.getByRole('button', { name: 'Use this provider' })).toBeInTheDocument()
    const gemini = within(card(GEMINI))
    expect(gemini.getByText('Not connected')).toBeInTheDocument()
    expect(gemini.getByRole('button', { name: 'Connect' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/apiKey/)
  })

  it('TC-C-2920: notice, h1 focus and the Settings breadcrumb', async () => {
    const { router } = await open(aiServer(), '/settings/ai')
    expect(router.state.location.pathname).toBe('/settings/ai')
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
    expect(screen.getByRole('note')).toHaveTextContent(/your account and terms/)
    expect(screen.getByRole('note')).toHaveTextContent(/never sends share counts, prices or cost amounts/)
    expect(screen.getByRole('note')).toHaveTextContent(/never shown again/)
    expect(document.title).toBe('AI providers · Investhesis')
    expect(screen.getByRole('navigation', { name: 'breadcrumb' })).toHaveTextContent('Settings')
  })

  it('TC-C-2922: the no-active line only when something is saved and nothing is active', async () => {
    await open(aiServer([conn('anthropic'), conn('openai')]))
    expect(screen.getByText('No provider is active. Choose one to use AI features.')).toBeInTheDocument()
  })

  it('TC-C-2922: nothing saved shows three Connect buttons and no line', async () => {
    await open(aiServer([]))
    expect(screen.getAllByRole('button', { name: 'Connect' })).toHaveLength(3)
    expect(screen.queryByText(/No provider is active/)).not.toBeInTheDocument()
  })

  it('TC-C-2923: unavailable, load error with Retry, and the loading skeleton', async () => {
    await open(aiServer([], false))
    expect(screen.getByText('AI setup is not available on this server.')).toBeInTheDocument()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('TC-C-2923: a failed read is a local alert with Retry, not the route error page', async () => {
    let fail = true
    const stub = aiServer()
    stub.on('GET /ai/connections', () => {
      if (fail) throw new ApiError(500, { code: 'internal' })
      return { available: true, connections: aiA() }
    })
    await open(stub)
    expect(screen.getByText('AI settings could not be loaded.')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByRole('region', { name: CLAUDE })
  })

  it('TC-C-2923: while the first read is pending the app skeleton is busy (no cards)', async () => {
    const gate = deferred<unknown>()
    const stub = aiServer()
    stub.on('GET /ai/connections', () => gate.promise)
    const { renderApp } = await import('@/test/render-app')
    const view = renderApp('/settings/ai', stub)
    await waitFor(() => expect(view.container.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    gate.resolve({ available: true, connections: [] })
    await screen.findByRole('region', { name: CLAUDE })
  })

  it('TC-C-2947: an unknown provider is ignored, a duplicate shows once and a broken check reads as not checked', async () => {
    const stub = aiServer()
    stub.on('GET /ai/connections', {
      available: true,
      connections: [
        { ...conn('anthropic', { active: true }), check: { status: 'connected' } },
        { ...conn('anthropic', { keyHint: 'zzzz' }) },
        { ...conn('openai'), provider: 'mistral' },
      ],
    })
    await open(stub)
    expect(screen.getAllByRole('region')).toHaveLength(3)
    expect(within(card(CLAUDE)).getByText('Not checked yet')).toBeInTheDocument()
    expect(within(card(CLAUDE)).getByText('•••• 0000')).toBeInTheDocument()
  })

  it('TC-C-2950: /settings/x is the not-found page', async () => {
    const { router } = await open(aiServer())
    await router.navigate('/settings/x')
    await screen.findByText('Page not found')
  })
})

describe('Connect and Change dialogs', () => {
  const connectGemini = async () => {
    await userEvent.click(within(card(GEMINI)).getByRole('button', { name: 'Connect' }))
    return screen.findByRole('dialog', { name: `Connect ${GEMINI}` })
  }
  const keyField = () => screen.getByLabelText(/API key/, { selector: 'input' })

  it('TC-C-2924: structure of the Connect dialog', async () => {
    await open(aiServer())
    const dialog = await connectGemini()
    await waitFor(() => expect(keyField()).toHaveFocus())
    expect(keyField()).toHaveAttribute('type', 'password')
    expect(keyField()).toHaveAttribute('autocomplete', 'off')
    expect(keyField()).toHaveAttribute('spellcheck', 'false')
    expect(keyField()).toHaveAttribute('autocapitalize', 'none')
    expect(keyField()).toHaveClass('font-mono')
    const show = within(dialog).getByRole('button', { name: 'Show key' })
    expect(show).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(show)
    expect(keyField()).toHaveAttribute('type', 'text')
    expect(show).toHaveAttribute('aria-pressed', 'true')
    const link = within(dialog).getByRole('link')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveAttribute('href', 'https://aistudio.google.com/apikey')
    expect(within(dialog).getByRole('combobox', { name: 'Model' })).toHaveTextContent('Gemini 3.8 Flash')
  })

  it('TC-U-2914: connect sends once and forgets the key', async () => {
    const gate = deferred<unknown>()
    const real = aiServer(aiA(), true, { gate: { save: gate.promise } })
    await open(real)
    const dialog = await connectGemini()
    await userEvent.type(keyField(), 'AIza-test-0000000000-ok')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save and check' }))
    const saving = await within(dialog).findByRole('button', { name: 'Checking…' })
    expect(saving).toHaveAttribute('aria-disabled', 'true')
    expect(keyField()).toHaveValue('')
    expect(document.body.innerHTML).not.toContain('AIza-test-0000000000-ok')
    await userEvent.click(saving)
    gate.resolve(undefined)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const puts = real.callsTo('PUT /ai/connections/gemini')
    expect(puts).toHaveLength(1)
    expect(puts[0]!.body).toEqual({ apiKey: 'AIza-test-0000000000-ok', model: 'gemini-3.8-flash' })
    expect(toast.success).toHaveBeenCalled()
    expect(JSON.stringify(window.sessionStorage) + JSON.stringify(window.localStorage)).not.toContain('AIza')
    expect(document.body.innerHTML).not.toContain('AIza-test-0000000000-ok')
  })

  it('TC-U-2915: validation before sending', async () => {
    const stub = aiServer()
    await open(stub)
    const dialog = await connectGemini()
    const save = () => userEvent.click(within(dialog).getByRole('button', { name: 'Save and check' }))
    await save()
    expect(within(dialog).getByText('Enter your API key')).toBeInTheDocument()
    expect(keyField()).toHaveAttribute('aria-invalid', 'true')
    await userEvent.type(keyField(), 'abc def ghijklmnopqrstu')
    await save()
    expect(within(dialog).getByText('The key cannot contain spaces')).toBeInTheDocument()
    await userEvent.clear(keyField())
    await userEvent.type(keyField(), 'x'.repeat(19))
    await save()
    expect(within(dialog).getByText('The key must be 20 to 300 characters')).toBeInTheDocument()
    await userEvent.clear(keyField())
    await userEvent.type(keyField(), KEY)
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Model' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Other model id…' }))
    const custom = await within(dialog).findByRole('textbox', { name: 'Model id' })
    await userEvent.type(custom, 'has space')
    await save()
    expect(within(dialog).getByText(/Use 1 to 100 letters/)).toBeInTheDocument()
    expect(stub.callsTo('PUT /ai/connections/gemini')).toHaveLength(0)
  })

  it('TC-C-2925: a typed model id is sent as typed and a curated pick is sent as its id', async () => {
    const stub = aiServer()
    await open(stub)
    const dialog = await connectGemini()
    await userEvent.type(keyField(), KEY)
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Model' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Other model id…' }))
    await userEvent.type(await within(dialog).findByRole('textbox', { name: 'Model id' }), 'models/gemini-x')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save and check' }))
    await waitFor(() => expect(stub.callsTo('PUT /ai/connections/gemini')).toHaveLength(1))
    expect(stub.callsTo('PUT /ai/connections/gemini')[0]!.body).toEqual({ apiKey: KEY, model: 'models/gemini-x' })
  })

  it('TC-U-2916: Change keeps the key when left empty', async () => {
    const stub = aiServer()
    await open(stub)
    await userEvent.click(within(card(CLAUDE)).getByRole('button', { name: 'Change' }))
    const dialog = await screen.findByRole('dialog', { name: `Change ${CLAUDE}` })
    expect(within(dialog).getByText('Leave empty to keep the saved key •••• 1a2b')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Model' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Claude Opus 5.5' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save and check' }))
    await waitFor(() => expect(stub.callsTo('PUT /ai/connections/anthropic')).toHaveLength(1))
    const body = stub.callsTo('PUT /ai/connections/anthropic')[0]!.body as object
    expect(body).toEqual({ model: 'claude-opus-5-5' })
    expect('apiKey' in body).toBe(false)
  })

  it('TC-C-2931: Change on a custom id preselects Other with the id', async () => {
    await open(aiServer())
    await userEvent.click(within(card('OpenAI')).getByRole('button', { name: 'Change' }))
    const dialog = await screen.findByRole('dialog', { name: 'Change OpenAI' })
    expect(within(dialog).getByRole('combobox', { name: 'Model' })).toHaveTextContent('Other model id…')
    expect(within(dialog).getByRole('textbox', { name: 'Model id' })).toHaveValue('my-gpt:v1')
  })

  it('TC-C-2930: server problems keep the dialog open with the key cleared', async () => {
    const stub = aiServer(aiA(), true, {
      fail: { save: () => { throw new ApiError(429, { code: 'too_many_checks' }, undefined, 20) } },
    })
    await open(stub)
    const dialog = await connectGemini()
    await userEvent.type(keyField(), KEY)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save and check' }))
    expect(await within(dialog).findByText('Too many checks. Try again in 20 seconds.')).toBeInTheDocument()
    expect(keyField()).toHaveValue('')
    await waitFor(() => expect(keyField()).toHaveFocus())
    expect(document.body.innerHTML).not.toContain(KEY)
  })

  it('TC-C-2930: field problems from the API show under the field', async () => {
    const stub = aiServer(aiA(), true, {
      fail: { save: () => { throw new ApiError(400, { code: 'validation_failed', errors: [{ path: 'apiKey', message: 'must not contain whitespace' }] }) } },
    })
    await open(stub)
    const dialog = await connectGemini()
    await userEvent.type(keyField(), KEY)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save and check' }))
    await waitFor(() => expect(keyField()).toHaveAttribute('aria-invalid', 'true'))
    expect(keyField()).toHaveFocus()
  })

  it('TC-C-2927: Esc clears the typed key and a reopened dialog is empty', async () => {
    await open(aiServer())
    await connectGemini()
    await userEvent.type(keyField(), KEY)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(document.body.innerHTML).not.toContain(KEY)
    await userEvent.click(within(card(GEMINI)).getByRole('button', { name: 'Connect' }))
    await screen.findByRole('dialog')
    expect(keyField()).toHaveValue('')
  })

  it('TC-C-2949: Esc while saving does not cancel it; the card shows the answer', async () => {
    const gate = deferred<unknown>()
    const stub = aiServer(aiA(), true, { status: 'key_refused', gate: { save: gate.promise } })
    await open(stub)
    await connectGemini()
    await userEvent.type(keyField(), KEY)
    await userEvent.click(screen.getByRole('button', { name: 'Save and check' }))
    await screen.findByRole('button', { name: 'Checking…' })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    gate.resolve(undefined)
    await waitFor(() => expect(within(card(GEMINI)).getByText('Key refused')).toBeInTheDocument())
    expect(toast).toHaveBeenCalled()
  })

  it('TC-C-2929: after the first save focus lands on Test connection', async () => {
    await open(aiServer([]))
    await userEvent.click(within(card(GEMINI)).getByRole('button', { name: 'Connect' }))
    await screen.findByRole('dialog')
    await userEvent.type(keyField(), KEY)
    await userEvent.click(screen.getByRole('button', { name: 'Save and check' }))
    // The closing dialog hides the page from the accessibility tree until it is gone, so look the card up again each try.
    const test = await waitFor(() => within(card(GEMINI)).getByRole('button', { name: 'Test connection' }), { timeout: 5000 })
    await waitFor(() => expect(test).toHaveFocus())
    expect(within(card(GEMINI)).getByText('Active')).toBeInTheDocument()
  })
})

describe('card actions', () => {
  it('TC-U-2917: Test connection keeps focus, announces, then words a 429', async () => {
    let limited = false
    const stub = aiServer(aiA(), true, { fail: { check: () => { if (limited) throw new ApiError(429, { code: 'too_many_checks' }, undefined, 20) } } })
    await open(stub)
    const test = within(card(CLAUDE)).getByRole('button', { name: 'Test connection' })
    await userEvent.click(test)
    await waitFor(() => expect(stub.callsTo('POST /ai/connections/anthropic/check')).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole('status', { hidden: true, name: '' })).toBeDefined())
    expect(test).toHaveFocus()
    await waitFor(() => expect(document.querySelector('[role=status][aria-live=polite]')).toHaveTextContent(`${CLAUDE}: Connected`))
    limited = true
    await userEvent.click(test)
    await waitFor(() => expect(document.querySelector('[role=status][aria-live=polite]')).toHaveTextContent('Too many checks. Try again in 20 seconds.'))
    expect(test).toHaveFocus()
  })

  it('TC-C-2932: a double press sends one check and the busy button keeps focus', async () => {
    const gate = deferred<unknown>()
    const stub = aiServer(aiA(), true, { gate: { check: gate.promise } })
    await open(stub)
    const test = within(card(CLAUDE)).getByRole('button', { name: 'Test connection' })
    await userEvent.click(test)
    const busy = await within(card(CLAUDE)).findByRole('button', { name: 'Checking…' })
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(busy)
    expect(stub.callsTo('POST /ai/connections/anthropic/check')).toHaveLength(1)
    expect(busy).toHaveFocus()
    gate.resolve(undefined)
  })

  it('TC-U-2918: Use this provider moves Active and focus; Remove returns focus to Connect', async () => {
    const stub = aiServer()
    await open(stub)
    await userEvent.click(within(card('OpenAI')).getByRole('button', { name: 'Use this provider' }))
    await waitFor(() => expect(stub.callsTo('PUT /ai/active')[0]!.body).toEqual({ provider: 'openai' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'OpenAI' })).toHaveFocus())
    await waitFor(() => expect(within(card('OpenAI')).getByText('Active')).toBeInTheDocument())
    expect(toast.success).toHaveBeenCalledWith('OpenAI is now the active provider')

    await userEvent.click(within(card('OpenAI')).getByRole('button', { name: 'Remove' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('No provider will be active until you choose one.')
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(stub.callsTo('DELETE /ai/connections/openai')).toHaveLength(1))
    const connect = await waitFor(() => within(card('OpenAI')).getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(connect).toHaveFocus())
    expect(screen.getByText('No provider is active. Choose one to use AI features.')).toBeInTheDocument()
    expect(screen.queryByText(/Undo/)).not.toBeInTheDocument()
  })

  it('TC-C-2934: removing an inactive connection does not mention the active line', async () => {
    await open(aiServer())
    await userEvent.click(within(card('OpenAI')).getByRole('button', { name: 'Remove' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).not.toHaveTextContent('No provider will be active')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(within(card('OpenAI')).getByRole('button', { name: 'Remove' })).toHaveFocus())
  })

  it('TC-C-2932: a 404 on check words a neutral problem', async () => {
    const stub = aiServer(aiA(), true, { fail: { check: () => { throw new ApiError(404, { code: 'not_found' }) } } })
    await open(stub)
    await userEvent.click(within(card(CLAUDE)).getByRole('button', { name: 'Test connection' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This connection no longer exists.'))
  })

  it('TC-C-2946: a 401 raises no toast and no inline error', async () => {
    const stub = aiServer(aiA(), true, { fail: { check: () => { throw new ApiError(401, { code: 'unauthenticated' }) } } })
    await open(stub)
    await userEvent.click(within(card(CLAUDE)).getByRole('button', { name: 'Test connection' }))
    await waitFor(() => expect(stub.callsTo('POST /ai/connections/anthropic/check')).toHaveLength(1))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('TC-C-2942: opening dialogs sends nothing; each action re-reads once', async () => {
    const stub = aiServer()
    await open(stub)
    const reads = () => apiCalls(stub).filter((c) => c.method === 'GET').length
    expect(reads()).toBe(1)
    await userEvent.click(within(card(GEMINI)).getByRole('button', { name: 'Connect' }))
    await userEvent.keyboard('{Escape}')
    expect(apiCalls(stub)).toHaveLength(1)
    await userEvent.click(within(card(CLAUDE)).getByRole('button', { name: 'Test connection' }))
    await waitFor(() => expect(reads()).toBe(2))
    expect(apiCalls(stub)).toHaveLength(3)
  })
})

describe('account menu and language', () => {
  it('TC-U-2919: unavailable server and the Settings menu item', async () => {
    await open(aiServer([], false))
    expect(screen.getByText('AI setup is not available on this server.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    const at = items.findIndex((t) => t === 'Settings')
    expect(items[at - 1]).toBe('Account')
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toHaveAttribute('href', '/settings/preferences')
  })

  it('TC-C-2938: Thai in every state', async () => {
    const { withLanguage } = await import('@/test/i18n')
    await withLanguage('th', async () => {
      await open(aiServer())
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ผู้ให้บริการ AI')
      expect(within(card(CLAUDE)).getByText('เชื่อมต่อแล้ว')).toBeInTheDocument()
      expect(within(card(CLAUDE)).getByText(/ตรวจสอบเมื่อ 12 ธ\.ค\. 2026/)).toBeInTheDocument()
      await userEvent.click(within(card(GEMINI)).getByRole('button', { name: 'เชื่อมต่อ' }))
      const dialog = await screen.findByRole('dialog')
      await userEvent.click(within(dialog).getByRole('button', { name: 'บันทึกและตรวจสอบ' }))
      expect(within(dialog).getByText('ใส่คีย์ API ของคุณ')).toBeInTheDocument()
    })
  })
})

describe('static', () => {
  it('TC-C-2941: the sources hold no storage, html injection, console, provider host or fetch', async () => {
    const { readdirSync, readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const dir = join(__dirname)
    const files = [
      ...readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !/test|cases-helpers/.test(f)).map((f) => join(dir, f)),
      ...readdirSync(join(dir, 'components')).map((f) => join(dir, 'components', f)),
    ]
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      expect(src, f).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|dangerouslySetInnerHTML|console\./)
      expect(src, f).not.toMatch(/api\.anthropic|api\.openai|googleapis|\bfetch\(/)
    }
  })
})
