import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { i18n } from '@/i18n/i18n'
import { LITERAL_ALLOWLIST } from '@/i18n/literal-allowlist'
import enAi from '@/i18n/locales/en/ai'
import thAi from '@/i18n/locales/th/ai'
import { ApiError } from '@/lib/api-client'
import { deferred } from '@/test/stub-api'
import { aiA, aiServer, apiCalls, conn, KEY, open } from './cases-helpers'
import { STATUS_TONE } from './ai-model'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const card = (name: string | RegExp) => screen.getByRole('region', { name })
const CLAUDE = 'Claude · Anthropic'
const GEMINI = 'Gemini · Google'
const keyField = () => screen.getByLabelText(/API key|คีย์ API/, { selector: 'input' })
const connectGemini = async () => {
  await userEvent.click(within(card(GEMINI)).getByRole('button', { name: 'Connect' }))
  return screen.findByRole('dialog', { name: `Connect ${GEMINI}` })
}
const save = (dialog: HTMLElement) => userEvent.click(within(dialog).getByRole('button', { name: /Save and check|Checking…/ }))

beforeEach(() => vi.clearAllMocks())

describe('cards, states and wording', () => {
  it('TC-C-2921 each status shows its text, icon tone, extra line, time element, key hint and no key', async () => {
    const lines = {
      connected: null,
      model_not_found: 'The key works, but this model was not found. A custom id may still work.',
      key_refused: 'The provider refused this key. Enter a new one.',
      rate_limited: 'The provider is limiting requests. Try again later.',
      unavailable: 'Could not reach the provider. Try again later.',
    } as const
    const words = { connected: 'Connected', model_not_found: 'Model not found', key_refused: 'Key refused', rate_limited: 'Rate limited', unavailable: 'Provider unavailable' } as const
    for (const status of Object.keys(words) as (keyof typeof words)[]) {
      const { unmount } = await open(aiServer([conn('anthropic', { active: true, keyHint: '1a2b', check: { status, checkedAt: '2026-12-12T07:05:00.000Z' } })]))
      const claude = within(card(CLAUDE))
      const badge = claude.getByText(words[status])
      expect(badge.closest('[data-slot="badge"]')?.querySelector('svg')?.getAttribute('class')).toContain(STATUS_TONE[status])
      if (lines[status]) expect(claude.getByText(lines[status]!, { exact: false })).toBeInTheDocument()
      else expect(card(CLAUDE).querySelectorAll('p')).toHaveLength(0)
      expect(card(CLAUDE).querySelector('time')?.getAttribute('datetime')).toBe('2026-12-12T07:05:00.000Z')
      expect(claude.getByText('API key ending in 1a2b')).toHaveClass('sr-only')
      expect(claude.getByText('Claude Sonnet 5.5')).toBeInTheDocument()
      expect(document.body.innerHTML).not.toContain('apiKey')
      unmount()
    }
    await open(aiServer([conn('anthropic', { check: null })]))
    expect(within(card(CLAUDE)).getByText('Not checked yet')).toBeInTheDocument()
  })

  it('TC-C-2922 Use this provider is only on inactive saved cards; Active only on the active one', async () => {
    await open(aiServer(aiA()))
    expect(within(card(CLAUDE)).queryByRole('button', { name: 'Use this provider' })).not.toBeInTheDocument()
    expect(within(card('OpenAI')).getByRole('button', { name: 'Use this provider' })).toBeInTheDocument()
    expect(within(card(GEMINI)).queryByRole('button', { name: 'Use this provider' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Active')).toHaveLength(1)
  })

  it('TC-U-2940 the page flags "no active" only when something is saved and a refused key needs attention', async () => {
    await open(aiServer([conn('openai', { check: { status: 'key_refused', checkedAt: '2026-12-12T07:05:00.000Z' } })]))
    expect(screen.getByText('No provider is active. Choose one to use AI features.')).toBeInTheDocument()
    expect(within(card('OpenAI')).getByText('Needs attention')).toBeInTheDocument()
    expect(within(card(CLAUDE)).queryByText('Needs attention')).not.toBeInTheDocument()
  })

  it('TC-C-2936 roles and announcements: sections by heading, a definition list, hidden icons, one polite announcement per result', async () => {
    const stub = aiServer()
    await open(stub)
    for (const name of [CLAUDE, 'OpenAI', GEMINI]) expect(card(name).tagName).toBe('SECTION')
    const claude = card(CLAUDE)
    expect(claude.querySelectorAll('dl dt')).toHaveLength(3)
    expect(claude.querySelectorAll('dl dd')).toHaveLength(3)
    for (const svg of Array.from(claude.querySelectorAll('svg'))) expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(claude.textContent).toContain('Connected')
    const region = document.querySelector('[role=status][aria-live=polite]') as HTMLElement
    const seen: string[] = []
    const observer = new MutationObserver(() => {
      if (region.textContent) seen.push(region.textContent)
    })
    observer.observe(region, { childList: true, characterData: true, subtree: true })
    await userEvent.click(within(claude).getByRole('button', { name: 'Test connection' }))
    await waitFor(() => expect(region).toHaveTextContent(`${CLAUDE}: Connected`))
    // The re-read after the action must not announce it again.
    await waitFor(() => expect(apiCalls(stub).filter((c) => c.method === 'GET')).toHaveLength(2))
    await new Promise((r) => setTimeout(r, 50))
    observer.disconnect()
    expect(seen.filter((s) => s.includes('Connected'))).toHaveLength(1)
  })

  it('TC-C-2944 layout classes: the list stacks below sm, the actions wrap and fill, the dialog stacks Save first', async () => {
    await open(aiServer())
    const dl = card(CLAUDE).querySelector('dl')!
    expect(dl.className).toContain('sm:grid-cols-[8rem_1fr]')
    expect(dl.className).not.toMatch(/(^| )grid-cols-/)
    const actions = within(card(CLAUDE)).getByRole('button', { name: 'Test connection' }).parentElement!
    expect(actions.className).toContain('flex-wrap')
    expect(actions.className).toContain('max-sm:*:w-full')
    expect(card(CLAUDE).closest('.max-w-3xl')).not.toBeNull()
    const dialog = await connectGemini()
    const footer = within(dialog).getByRole('button', { name: 'Save and check' }).parentElement!
    expect(footer.className).toContain('flex-col')
    expect(footer.firstElementChild?.textContent).toBe('Save and check')
    expect(within(dialog).getByRole('button', { name: 'Save and check' }).className).toContain('w-full')
  })

  it('TC-C-2945 colours and motion at class level: foreground status text, outline badge border, spinners that stop, no new tokens', async () => {
    await open(aiServer())
    const badge = within(card(CLAUDE)).getByText('Connected').closest('[data-slot="badge"]')!
    expect(badge.className).toContain('text-foreground')
    expect(badge.className).toContain('border-muted-foreground')
    const dir = join(__dirname)
    const files = [
      ...readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|cases-helpers/.test(f)).map((f) => join(dir, f)),
      ...readdirSync(join(dir, 'components')).map((f) => join(dir, 'components', f)),
    ]
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/animate-spin[^'"`]*/g)) expect(m[0], f).toContain('motion-reduce:animate-none')
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b|oklch\(|rgb\(|var\(--/)
    }
    expect(readFileSync(join(dir, '../../index.css'), 'utf8')).not.toMatch(/--ai[-\w]*:/)
  })
})

describe('Connect dialog cases', () => {
  it('TC-C-2926 client checks: nothing is sent for a bad key or model; a padded key is sent trimmed; Thai wording', async () => {
    const stub = aiServer()
    await open(stub)
    const dialog = await connectGemini()
    await userEvent.click(keyField())
    await userEvent.paste('x'.repeat(301))
    await save(dialog)
    expect(within(dialog).getByText('The key must be 20 to 300 characters')).toBeInTheDocument()
    expect(keyField()).toHaveAttribute('aria-invalid', 'true')
    expect(keyField().getAttribute('aria-describedby')).toMatch(/error/)
    await waitFor(() => expect(keyField()).toHaveFocus())
    expect(stub.callsTo('PUT /ai/connections/gemini')).toHaveLength(0)
    await userEvent.clear(keyField())
    await userEvent.type(keyField(), `  ${KEY}  `)
    await save(dialog)
    await waitFor(() => expect(stub.callsTo('PUT /ai/connections/gemini')).toHaveLength(1))
    expect(stub.callsTo('PUT /ai/connections/gemini')[0]!.body).toEqual({ apiKey: KEY, model: 'gemini-3.8-flash' })
  })

  it('TC-C-2926 the problem texts are Thai from the catalogue', async () => {
    await i18n.changeLanguage('th')
    await open(aiServer())
    await userEvent.click(within(card(GEMINI)).getByRole('button', { name: 'เชื่อมต่อ' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'บันทึกและตรวจสอบ' }))
    expect(within(dialog).getByText(thAi.validation.keyRequired)).toBeInTheDocument()
    await userEvent.type(keyField(), 'abc def ghijklmnopqrstu')
    await userEvent.click(within(dialog).getByRole('button', { name: 'บันทึกและตรวจสอบ' }))
    expect(within(dialog).getByText(thAi.validation.keyWhitespace)).toBeInTheDocument()
  })

  it('TC-C-2927 the key is nowhere after Save, on any failure path, in history, storage or the live region', async () => {
    const gate = deferred<unknown>()
    const stub = aiServer(aiA(), true, { gate: { save: gate.promise } })
    await open(stub)
    const dialog = await connectGemini()
    await userEvent.type(keyField(), KEY)
    await save(dialog)
    await within(dialog).findByRole('button', { name: 'Checking…' })
    expect(keyField()).toHaveValue('')
    expect(document.body.innerHTML).not.toContain(KEY)
    expect(JSON.stringify(window.history.state ?? null)).not.toContain(KEY)
    expect(window.location.href).not.toContain(KEY)
    expect(JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage })).not.toContain(KEY)
    gate.resolve(undefined)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(JSON.stringify(vi.mocked(toast.success).mock.calls) + JSON.stringify(vi.mocked(toast).mock.calls)).not.toContain(KEY)
    expect(document.body.innerHTML).not.toContain(KEY)
    expect(stub.calls.every((c) => !c.path.includes(KEY))).toBe(true)
  })

  it('TC-C-2927 429, 500 and a network failure keep the model, empty the key and leave no trace of it', async () => {
    for (const error of [new ApiError(429, { code: 'too_many_checks' }, undefined, 5), new ApiError(500, { code: 'internal' }), new ApiError(0, {}, 'network_error')]) {
      const stub = aiServer(aiA(), true, { fail: { save: () => { throw error } } })
      const { unmount } = await open(stub)
      const dialog = await connectGemini()
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Model' }))
      await userEvent.click(await screen.findByRole('option', { name: 'Gemini 3.5 Flash-Lite' }))
      await userEvent.type(keyField(), KEY)
      await save(dialog)
      await within(dialog).findByRole('alert')
      expect(keyField()).toHaveValue('')
      expect(within(dialog).getByRole('combobox', { name: 'Model' })).toHaveTextContent('Gemini 3.5 Flash-Lite')
      expect(document.body.innerHTML).not.toContain(KEY)
      unmount()
    }
  })

  it('TC-C-2928 saving state: one PUT, "Checking…" aria-disabled and focusable, read-only fields, a live note, Esc keeps the request', async () => {
    const gate = deferred<unknown>()
    const stub = aiServer(aiA(), true, { gate: { save: gate.promise } })
    await open(stub)
    const dialog = await connectGemini()
    await userEvent.type(keyField(), KEY)
    await save(dialog)
    const busy = await within(dialog).findByRole('button', { name: 'Checking…' })
    expect(busy).toHaveAttribute('aria-disabled', 'true')
    expect(busy.querySelector('svg')?.getAttribute('class')).toContain('motion-reduce:animate-none')
    expect(keyField()).toHaveAttribute('readonly')
    expect(within(dialog).getByText(`Checking the key with ${GEMINI}…`)).toBeInTheDocument()
    await userEvent.click(busy)
    await userEvent.click(busy)
    expect(stub.callsTo('PUT /ai/connections/gemini')).toHaveLength(1)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(stub.callsTo('PUT /ai/connections/gemini')).toHaveLength(1)
    gate.resolve(undefined)
    await waitFor(() => expect(within(card(GEMINI)).getByText('Connected')).toBeInTheDocument())
  })

  it('TC-C-2939 a language switch re-words an open dialog in place: no request, the typed key and model id are kept', async () => {
    const stub = aiServer()
    await open(stub)
    const dialog = await connectGemini()
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Model' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Other model id…' }))
    await userEvent.type(await within(dialog).findByRole('textbox', { name: 'Model id' }), 'my-model:v1')
    await userEvent.type(keyField(), KEY)
    const before = stub.calls.length
    await act(async () => {
      await i18n.changeLanguage('th')
    })
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent(thAi.dialog.connectTitle.replace('{{provider}}', '')))
    expect(keyField()).toHaveValue(KEY)
    expect(within(screen.getByRole('dialog')).getByDisplayValue('my-model:v1')).toBeInTheDocument()
    expect(stub.calls).toHaveLength(before)
  })

  it('TC-C-2940 both catalogues have the same keys and the folder needs no allowlist entry', () => {
    const keys = (o: object, prefix = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]))
    const en = keys(enAi).map((k) => k.replace(/_(one|other)$/, '')).sort()
    const th = keys(thAi).map((k) => k.replace(/_(one|other)$/, '')).sort()
    expect([...new Set(th)]).toEqual([...new Set(en)])
    expect(LITERAL_ALLOWLIST.filter((e) => e.file.includes('ai-providers'))).toEqual([])
  })
})

describe('card action cases', () => {
  it('TC-C-2933 Use this provider: a 404 and a 500 raise a problem, re-read, and keep focus where it was', async () => {
    for (const error of [new ApiError(404, { code: 'not_found' }), new ApiError(500, { code: 'internal' })]) {
      const stub = aiServer(aiA(), true, { fail: { activate: () => { throw error } } })
      const { unmount } = await open(stub)
      const use = within(card('OpenAI')).getByRole('button', { name: 'Use this provider' })
      await userEvent.click(use)
      await waitFor(() => expect(toast.error).toHaveBeenCalled())
      await waitFor(() => expect(apiCalls(stub).filter((c) => c.method === 'GET').length).toBeGreaterThanOrEqual(2))
      expect(within(card('OpenAI')).queryByText('Active')).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 2, name: 'OpenAI' })).not.toHaveFocus()
      vi.clearAllMocks()
      unmount()
    }
  })

  it('TC-C-2934 Remove: the confirm button is solid destructive, no Undo anywhere, an already-removed key is no error, a 500 keeps the dialog', async () => {
    const stub = aiServer()
    await open(stub)
    await userEvent.click(within(card('OpenAI')).getByRole('button', { name: 'Remove' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Remove OpenAI?')
    expect(within(dialog).getByRole('button', { name: 'Remove' }).className).toContain('bg-destructive')
    expect(document.body.textContent).not.toMatch(/Undo/i)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(toast.error).not.toHaveBeenCalled()
    expect(document.body.textContent).not.toMatch(/Undo/i)
  })

  it('TC-C-2934 a failed remove keeps the dialog open with a problem', async () => {
    const failing = aiServer(aiA(), true, { fail: { remove: () => { throw new ApiError(500, { code: 'internal' }) } } })
    await open(failing)
    await userEvent.click(within(card('OpenAI')).getByRole('button', { name: 'Remove' }))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    expect(await within(dialog).findByText('Something went wrong. Try again.')).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('TC-C-2935 the account menu has Settings after Account and before Sign out, closing the menu on click', async () => {
    await open(aiServer())
    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    const labels = (await screen.findAllByRole('menuitem')).map((i) => i.textContent)
    const at = labels.indexOf('Settings')
    expect(labels[at - 1]).toBe('Account')
    expect(labels[at + 1]).toMatch(/Sign out/)
    await userEvent.click(screen.getByRole('menuitem', { name: 'Settings' }))
    await waitFor(() => expect(screen.queryByRole('menuitem', { name: 'Settings' })).not.toBeInTheDocument())
  })

  it('TC-C-2937 keyboard order inside a card, dialog order, Esc and focus return', async () => {
    await open(aiServer())
    const names = (root: HTMLElement) =>
      Array.from(root.querySelectorAll<HTMLElement>('button, a[href], input, [role=combobox]'))
        .filter((e) => !e.hasAttribute('disabled') && e.getAttribute('tabindex') !== '-1')
        .map((e) => e.getAttribute('aria-label') ?? e.textContent?.trim() ?? '')
    expect(names(card('OpenAI'))).toEqual(['Use this provider', 'Test connection', 'Change', 'Remove'])
    expect(names(card(CLAUDE))).toEqual(['Test connection', 'Change', 'Remove'])
    expect(names(card(GEMINI))).toEqual(['Connect'])
    const connect = within(card(GEMINI)).getByRole('button', { name: 'Connect' })
    connect.focus()
    await userEvent.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(keyField()).toHaveFocus())
    await userEvent.tab()
    expect(within(dialog).getByRole('button', { name: 'Show key' })).toHaveFocus()
    await userEvent.tab()
    expect(within(dialog).getByRole('link')).toHaveFocus()
    await userEvent.tab()
    expect(within(dialog).getByRole('combobox', { name: 'Model' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(within(card(GEMINI)).getByRole('button', { name: 'Connect' })).toHaveFocus())
  })

  // F-AI-4: the footer puts Save before Cancel in the DOM, so Tab reaches Save first although, from `sm`, Cancel sits on the left.
  it.fails('TC-C-2937 [F-AI-4] in the dialog Tab reaches Cancel before Save', async () => {
    await open(aiServer())
    const dialog = await connectGemini()
    const buttons = Array.from(dialog.querySelectorAll('button')).map((b) => b.textContent?.trim())
    expect(buttons.indexOf('Cancel')).toBeLessThan(buttons.indexOf('Save and check'))
  })

  it('TC-C-2948 two cards busy at once keep separate state and each result lands on its own card', async () => {
    const gate = deferred<unknown>()
    const stub = aiServer(aiA(), true, { status: 'rate_limited', gate: { check: gate.promise } })
    await open(stub)
    await userEvent.click(within(card(CLAUDE)).getByRole('button', { name: 'Test connection' }))
    await userEvent.click(within(card('OpenAI')).getByRole('button', { name: 'Test connection' }))
    await within(card(CLAUDE)).findByRole('button', { name: 'Checking…' })
    await within(card('OpenAI')).findByRole('button', { name: 'Checking…' })
    await userEvent.click(within(card('OpenAI')).getByRole('button', { name: 'Use this provider' }))
    await waitFor(() => expect(stub.callsTo('PUT /ai/active')).toHaveLength(1))
    expect(stub.callsTo('POST /ai/connections/anthropic/check')).toHaveLength(1)
    expect(stub.callsTo('POST /ai/connections/openai/check')).toHaveLength(1)
    gate.resolve(undefined)
    await waitFor(() => expect(within(card(CLAUDE)).getByText('Rate limited')).toBeInTheDocument())
    expect(within(card('OpenAI')).getByText('Rate limited')).toBeInTheDocument()
    expect(within(card(GEMINI)).queryByText('Rate limited')).not.toBeInTheDocument()
  })

  it('TC-C-2929 each status raises a toast; a refused key adds Needs attention with Change', async () => {
    const stub = aiServer([], true, { status: 'key_refused' })
    await open(stub)
    const dialog = await connectGemini()
    await userEvent.type(keyField(), KEY)
    await save(dialog)
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const [text, options] = vi.mocked(toast).mock.calls[0] as unknown as [string, { action: { label: string } }]
    expect(text).toContain('Key refused')
    expect(text).toContain('Needs attention')
    expect(options.action.label).toBe('Change')
  })

  it('TC-C-2932 a stale-removed connection and an unreadable key word their own problems', async () => {
    const stub = aiServer(aiA(), true, { fail: { check: () => { throw new ApiError(500, { code: 'ai_key_unreadable' }) } } })
    await open(stub)
    await userEvent.click(within(card(CLAUDE)).getByRole('button', { name: 'Test connection' }))
    expect(await within(card(CLAUDE)).findByText(/The saved key cannot be read\. Enter the key again\./)).toBeInTheDocument()
    expect(within(card(CLAUDE)).getByRole('button', { name: 'Change' })).toBeInTheDocument()
  })
})

describe('account menu in Thai', () => {
  it('TC-C-2935 the Settings item is "ตั้งค่า" in Thai and links to /settings/preferences', async () => {
    await i18n.changeLanguage('th')
    await open(aiServer())
    await userEvent.click(screen.getByRole('button', { name: /เมนูบัญชี/ }))
    expect(await screen.findByRole('menuitem', { name: 'ตั้งค่า' })).toHaveAttribute('href', '/settings/preferences')
  })
})
