import type { PortfolioSummary } from '@investhesis/domain'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { currencyBox, pickCurrency } from '@/test/currency'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
})

// Portfolio currency v1.1 T-008: TC-C-2000..2012, 2027 (portfolio side), 2029 (docs/features/portfolios/v1.1/test-cases.md).
const STAMP = '2026-01-01T00:00:00.000Z'
const pf = (id: string, name: string, extra: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  id,
  name,
  description: null,
  currency: null,
  createdAt: STAMP,
  updatedAt: STAMP,
  heldStocks: 0,
  transactions: 0,
  costBasis: { USD: null, THB: null }, cash: { THB: '0.0000', USD: '0.0000' },
  ...extra,
})
const api = (store: PortfolioSummary[]) =>
  new StubApi({ 'GET /portfolios': () => ({ items: store }), 'GET /settings': DEFAULT_SETTINGS, 'GET /stocks': { items: [] }, 'GET /lists': { items: [] } })
const openNew = async () => {
  await userEvent.click((await screen.findAllByRole('button', { name: /^(New portfolio|สร้างพอร์ตใหม่)/ }))[0] as HTMLElement)
  return within(await screen.findByRole('dialog'))
}
const openEdit = async (name: string) => {
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^(Actions for|การดำเนินการของ) ${name}`) }))
  await userEvent.click(await screen.findByRole('menuitem', { name: /(Edit…|แก้ไข…)/ }))
  return within(await screen.findByRole('dialog'))
}
const group = (d: ReturnType<typeof within>) => currencyBox(d)

describe('New portfolio: the Currency combobox', () => {
  it('TC-C-2000 shows a labelled combobox with USD and THB, none chosen, the hint, and sends no request on open', async () => {
    const stub = api([])
    renderApp('/portfolios', stub)
    await screen.findAllByRole('button', { name: 'New portfolio' })
    const before = stub.calls.length
    const d = await openNew()
    expect(stub.calls.length).toBe(before)
    const g = d.getByRole('combobox', { name: 'Currency' })
    expect(g).toHaveAttribute('aria-expanded', 'false')
    expect(g).toHaveTextContent('Select a Currency')
    expect(g).toHaveAccessibleDescription('Trades in this portfolio use this currency.')
    await userEvent.click(g)
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => [o.textContent, o.getAttribute('data-checked')])).toEqual([['USD', 'false'], ['THB', 'false']])
    expect(screen.getByRole('listbox', { name: 'Currency' })).toBeInTheDocument()
    // Esc closes only the list; the dialog stays and the trigger has focus again.
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument())
    expect(screen.getByRole('dialog', { name: 'New portfolio' })).toBeInTheDocument()
    await waitFor(() => expect(g).toHaveFocus())
  })

  it('TC-C-2001 a missing currency is a field error on the group with focus on the combobox and no request', async () => {
    const stub = api([])
    renderApp('/portfolios', stub)
    const d = await openNew()
    await userEvent.type(d.getByLabelText('Name'), 'Dime')
    await userEvent.click(d.getByRole('button', { name: 'Create' }))
    const error = await d.findByText('Choose a currency.')
    const g = group(d)
    expect(g).toHaveAttribute('aria-invalid', 'true')
    expect(g.closest('[data-invalid]')).not.toBeNull()
    expect(g.getAttribute('aria-describedby')).toBe('portfolio-currency-hint portfolio-currency-error')
    expect(error).not.toHaveAttribute('role')
    expect(error.id).toBe('portfolio-currency-error')
    expect(g).toHaveFocus()
    expect(stub.callsTo('POST /portfolios')).toHaveLength(0)
  })

  it('TC-C-2002 picking with Enter, the arrow keys and Enter clears the error and sends one body without an empty description', async () => {
    const stub = api([])
    stub.on('POST /portfolios', () => pf('n', 'Dime', { currency: 'THB' }))
    renderApp('/portfolios', stub)
    const d = await openNew()
    await userEvent.type(d.getByLabelText('Name'), 'Dime')
    await userEvent.click(d.getByRole('button', { name: 'Create' }))
    await d.findByText('Choose a currency.')
    expect(currencyBox(d)).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await screen.findByRole('option', { name: 'THB' })
    await userEvent.keyboard('{ArrowDown}')
    await waitFor(() => expect(screen.getByRole('option', { name: 'THB' })).toHaveAttribute('aria-selected', 'true'))
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(currencyBox(d)).toHaveTextContent('THB'))
    await waitFor(() => expect(currencyBox(d)).toHaveFocus())
    expect(d.queryByText('Choose a currency.')).not.toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(stub.callsTo('POST /portfolios')).toHaveLength(1))
    expect(stub.callsTo('POST /portfolios')[0]?.body).toEqual({ name: 'Dime', currency: 'THB' })
  })

  it('TC-C-2003 an empty name and no currency: no request and focus on Name', async () => {
    const stub = api([])
    renderApp('/portfolios', stub)
    const d = await openNew()
    await userEvent.click(d.getByRole('button', { name: 'Create' }))
    expect(await d.findByLabelText('Name')).toHaveFocus()
    expect(d.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true')
    expect(d.getByText('Choose a currency.')).toBeInTheDocument()
    expect(group(d)).toHaveAttribute('aria-invalid', 'true')
    expect(stub.callsTo('POST /portfolios')).toHaveLength(0)
  })

  it('TC-C-2009 the dialog mounts clean: name and currency start empty after a close and reopen, with no request', async () => {
    const stub = api([])
    renderApp('/portfolios', stub)
    let d = await openNew()
    await userEvent.type(d.getByLabelText('Name'), 'Typed')
    await pickCurrency(d, 'THB')
    await userEvent.click(d.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    d = await openNew()
    expect(d.getByLabelText('Name')).toHaveValue('')
    expect(group(d)).toHaveTextContent('Select a Currency')
    expect(stub.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })
})

describe('Edit portfolio: the Currency combobox', () => {
  it.each<[string, PortfolioSummary, { checked: string | null; disabled: boolean; hint: RegExp }]>([
    ['(NULL, 0)', pf('a', 'Alpha'), { checked: null, disabled: false, hint: /^Set the currency new trades/ }],
    ['(NULL, 5)', pf('a', 'Alpha', { transactions: 5 }), { checked: null, disabled: false, hint: /^Set the currency new trades/ }],
    ['(USD, 0)', pf('a', 'Alpha', { currency: 'USD' }), { checked: 'USD', disabled: false, hint: /^Trades in this portfolio use this currency\.$/ }],
    ['(USD, 3)', pf('a', 'Alpha', { currency: 'USD', transactions: 3 }), { checked: 'USD', disabled: true, hint: /^Locked because this portfolio has trades\.$/ }],
  ])('TC-C-2004 %s', async (_, portfolio, want) => {
    renderApp('/portfolios', api([portfolio, pf('s', 'Spare')]))
    const d = await openEdit('Alpha')
    const box = currencyBox(d)
    expect(box).toHaveTextContent(want.checked ?? 'Select a Currency')
    want.disabled ? expect(box).toBeDisabled() : expect(box).toBeEnabled()
    expect(group(d)).toHaveAccessibleDescription(want.hint)
    if (want.disabled) {
      // out of the tab order: the combobox takes no focus however far we tab inside the dialog
      for (let i = 0; i < 4; i++) {
        await userEvent.tab()
        expect(document.activeElement?.getAttribute('role')).not.toBe('combobox')
      }
    }
  })

  const edit = async (change: (d: ReturnType<typeof within>) => Promise<void>) => {
    const stub = api([pf('a', 'Alpha', { currency: 'USD' }), pf('s', 'Spare')])
    stub.on('PATCH /portfolios/:id', () => pf('a', 'Alpha', { currency: 'THB' }))
    renderApp('/portfolios', stub)
    const d = await openEdit('Alpha')
    await change(d)
    await userEvent.click(d.getByRole('button', { name: 'Save' }))
    return stub
  }
  it('TC-C-2005 only the currency changed sends { currency }', async () => {
    const stub = await edit((d) => pickCurrency(d, 'THB'))
    await waitFor(() => expect(stub.callsTo('PATCH /portfolios/a')).toHaveLength(1))
    expect(stub.callsTo('PATCH /portfolios/a')[0]?.body).toEqual({ currency: 'THB' })
  })
  it('TC-C-2005 only the name changed sends { name } with no currency key', async () => {
    const stub = await edit(async (d) => {
      await userEvent.clear(d.getByLabelText('Name'))
      await userEvent.type(d.getByLabelText('Name'), 'Alpha 2')
    })
    await waitFor(() => expect(stub.callsTo('PATCH /portfolios/a')).toHaveLength(1))
    expect(stub.callsTo('PATCH /portfolios/a')[0]?.body).toEqual({ name: 'Alpha 2' })
  })
  it('TC-C-2005 both changed sends both keys', async () => {
    const stub = await edit(async (d) => {
      await userEvent.type(d.getByLabelText('Name'), '2')
      await pickCurrency(d, 'THB')
    })
    await waitFor(() => expect(stub.callsTo('PATCH /portfolios/a')).toHaveLength(1))
    expect(stub.callsTo('PATCH /portfolios/a')[0]?.body).toEqual({ name: 'Alpha2', currency: 'THB' })
  })
  it('TC-C-2005 nothing changed says "No changes to save" and sends nothing', async () => {
    const stub = await edit(async () => {})
    await waitFor(() => expect(vi.mocked(toast)).toHaveBeenCalledWith('No changes to save'))
    expect(stub.callsTo('PATCH /portfolios/a')).toHaveLength(0)
  })

  it('TC-C-2006 the lock race shows on the field, locks the combobox, keeps the dialog and the typed name', async () => {
    const stub = api([pf('a', 'Alpha', { currency: 'USD' }), pf('s', 'Spare')])
    stub.on('PATCH /portfolios/:id', () => {
      throw new ApiError(409, { code: 'portfolio_currency_locked' })
    })
    renderApp('/portfolios', stub)
    const d = await openEdit('Alpha')
    await userEvent.type(d.getByLabelText('Name'), ' two')
    await pickCurrency(d, 'THB')
    await userEvent.click(d.getByRole('button', { name: 'Save' }))
    const text = "This portfolio now has trades, so its currency can't change."
    expect(await d.findByText(text)).toBeInTheDocument()
    expect(currencyBox(d)).toBeDisabled()
    expect(currencyBox(d)).toHaveTextContent('USD')
    expect(group(d)).toHaveAttribute('aria-invalid', 'true')
    expect(d.getByLabelText('Name')).toHaveValue('Alpha two')
    expect(screen.getByRole('dialog', { name: 'Edit portfolio' })).toBeInTheDocument()
    // The combobox is disabled, so the field's error text takes focus.
    await waitFor(() => expect(document.getElementById('portfolio-currency-error')).toHaveFocus())
  })

  it.each([
    ['400', () => new ApiError(400, { code: 'validation_failed', detail: 'LEAK-DETAIL', errors: [{ path: 'currency', message: 'LEAK-MSG' }] }), 'The portfolio could not be saved. Try again.'],
    ['404', () => new ApiError(404, { code: 'not_found', detail: 'LEAK-DETAIL' }), 'This portfolio no longer exists.'],
    ['500', () => new ApiError(500, { code: 'internal', detail: 'LEAK-DETAIL' }), 'The portfolio could not be saved. Try again.'],
    ['network', () => new ApiError(0, { code: 'network_error', detail: 'LEAK-DETAIL' }), 'The portfolio could not be saved. Try again.'],
  ])('TC-C-2007 a %s on a currency save shows generic text, never the API detail, and the dialog stays usable', async (_, make, text) => {
    const stub = api([pf('a', 'Alpha', { currency: 'USD' }), pf('s', 'Spare')])
    stub.on('PATCH /portfolios/:id', () => {
      throw make()
    })
    renderApp('/portfolios', stub)
    const d = await openEdit('Alpha')
    await pickCurrency(d, 'THB')
    await userEvent.click(d.getByRole('button', { name: 'Save' }))
    expect(await d.findByText(text)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('LEAK')
    expect(screen.getByRole('dialog', { name: 'Edit portfolio' })).toBeInTheDocument()
    expect(currencyBox(d)).toHaveTextContent('THB')
    expect(d.getByRole('button', { name: 'Save' })).not.toHaveAttribute('aria-disabled', 'true')
  })
})

describe('Set currency, cards and header', () => {
  it('TC-C-2008 Set currency opens Edit on the currency; Cancel returns to the button; Save shows the badge', async () => {
    const store = [pf('m', 'Main', { transactions: 5 }), pf('d', 'Dime', { currency: 'USD' })]
    const stub = api([])
    stub.on('GET /portfolios', () => ({ items: store }))
    stub.on('PATCH /portfolios/:id', () => {
      store[0] = pf('m', 'Main', { transactions: 5, currency: 'THB' })
      return store[0]
    })
    renderApp('/portfolios', stub)
    await screen.findByRole('heading', { level: 2, name: 'Main' })
    const set = () => screen.getByRole('button', { name: /^Set currency/ })
    await userEvent.click(set())
    let d = within(await screen.findByRole('dialog', { name: 'Edit portfolio' }))
    await waitFor(() => expect(currencyBox(d)).toHaveFocus())
    expect(d.getByLabelText('Name')).not.toHaveFocus()
    await userEvent.click(d.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(set()).toHaveFocus())
    await userEvent.click(set())
    d = within(await screen.findByRole('dialog', { name: 'Edit portfolio' }))
    await pickCurrency(d, 'THB')
    await userEvent.click(d.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(document.querySelector('[data-portfolio-currency="m"]')).toHaveTextContent('THB'))
    await waitFor(() => expect(document.activeElement).not.toBe(document.body))
  })

  it('TC-C-2010 card states: badges, italic "Currency not set" and a described ghost Set currency button', async () => {
    renderApp('/portfolios', api([pf('d', 'Dime', { currency: 'USD' }), pf('t', 'Dime THB', { currency: 'THB' }), pf('m', 'Main')]))
    await screen.findByRole('heading', { level: 2, name: 'Main' })
    expect(document.querySelector('[data-portfolio-currency="d"]')).toHaveTextContent('USD')
    expect(document.querySelector('[data-portfolio-currency="t"]')).toHaveTextContent('THB')
    const note = screen.getByText('Currency not set')
    expect(note.className).toContain('italic')
    const button = screen.getByRole('button', { name: /^Set currency/ })
    expect(button).toHaveAccessibleDescription('Currency not set')
    expect(screen.getAllByRole('button', { name: /Set currency/ })).toHaveLength(1)
  })

  it('TC-C-2011 detail header: the badge, or "Currency not set" with a Set currency button that re-reads after Save', async () => {
    const store = [pf('d', 'Dime', { currency: 'THB' }), pf('m', 'Main', { transactions: 2 })]
    const stub = api([])
    stub.on('GET /portfolios', () => ({ items: store }))
    stub.on('PATCH /portfolios/:id', () => {
      store[1] = pf('m', 'Main', { transactions: 2, currency: 'USD' })
      return store[1]
    })
    renderApp('/portfolios/d', stub)
    await screen.findByRole('heading', { level: 1, name: 'Dime' })
    expect(document.querySelector('[data-portfolio-currency="d"]')).toHaveTextContent('THB')
    cleanup()
    renderApp('/portfolios/m', stub)
    await screen.findByRole('heading', { level: 1, name: 'Main' })
    expect(screen.getByText('Currency not set')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Set currency/ }))
    const d = within(await screen.findByRole('dialog', { name: 'Edit portfolio' }))
    await pickCurrency(d, 'USD')
    await userEvent.click(d.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(document.querySelector('[data-portfolio-currency="m"]')).toHaveTextContent('USD'))
  })

  it.each<['THB' | null]>([['THB'], [null]])('TC-C-2012 Undo after a delete restores a portfolio whose currency is %s', async (currency) => {
    let store = [pf('e', 'Empty', { currency }), pf('d', 'Dime', { currency: 'USD', transactions: 1 })]
    const snapshot = { id: 'e', name: 'Empty', description: null, currency, createdAt: STAMP, updatedAt: STAMP }
    const stub = api([])
    stub.on('GET /portfolios', () => ({ items: store }))
    stub.on('DELETE /portfolios/:id', () => {
      store = store.filter((p) => p.id !== 'e')
      return { snapshot }
    })
    stub.on('POST /portfolios/restore', () => {
      store = [pf('e', 'Empty', { currency }), store[0] as PortfolioSummary]
      return pf('e', 'Empty', { currency })
    })
    renderApp('/portfolios', stub)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Empty' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete…/ }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Empty' })).not.toBeInTheDocument())
    // The Undo toast is raised after the re-read, so wait for it instead of reading the last call at once.
    const undo = await waitFor(() => {
      const found = vi.mocked(toast).mock.calls.find((c) => (c[1] as { action?: unknown } | undefined)?.action !== undefined)
      expect(found).toBeDefined()
      return found
    })
    ;(undo?.[1] as unknown as { action: { onClick: () => void } }).action.onClick()
    expect(await screen.findByRole('heading', { level: 2, name: 'Empty' })).toBeInTheDocument()
    expect((stub.callsTo('POST /portfolios/restore')[0]?.body as { entry: { currency: unknown } }).entry.currency).toBe(currency)
    expect(document.querySelector('[data-portfolio-currency="e"]')).toHaveTextContent(currency ?? 'Currency not set')
  })
})

describe('Thai and the catalogues', () => {
  it('TC-C-2027 the portfolio dialog and card states are Thai', async () => {
    const stub = api([pf('l', 'Locked', { currency: 'USD', transactions: 3 }), pf('m', 'Main')])
    const { toThai } = await import('@/i18n/cases-helpers')
    await toThai()
    renderApp('/portfolios', stub)
    await screen.findByRole('heading', { level: 2, name: 'Main' })
    expect(screen.getByText('ยังไม่ได้ตั้งสกุลเงิน')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^ตั้งสกุลเงิน/ })).toBeInTheDocument()
    const d = await openEdit('Locked')
    expect(d.getByRole('combobox', { name: 'สกุลเงิน' })).toHaveAccessibleDescription('ล็อกไว้เพราะพอร์ตนี้มีรายการซื้อขายแล้ว')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const n = await openNew()
    await userEvent.type(n.getByLabelText('ชื่อ'), 'Dime')
    await userEvent.click(n.getByRole('combobox', { name: 'สกุลเงิน' }))
    expect(await screen.findByRole('listbox', { name: 'สกุลเงิน' })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'สกุลเงิน' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    await userEvent.click(n.getByRole('button', { name: /^สร้าง/ }))
    await waitFor(() => expect(document.getElementById('portfolio-currency-error')).toHaveTextContent('เลือกสกุลเงิน'))
  })

  it('TC-C-2029 en and th catalogues carry the same keys and placeholders; the removed keys are gone and unreferenced', async () => {
    const { default: enP } = await import('@/i18n/locales/en/portfolios')
    const { default: thP } = await import('@/i18n/locales/th/portfolios')
    const { default: enS } = await import('@/i18n/locales/en/shares')
    const { default: thS } = await import('@/i18n/locales/th/shares')
    const { default: enK } = await import('@/i18n/locales/en/stocks')
    const { default: thK } = await import('@/i18n/locales/th/stocks')
    const flat = (o: unknown, prefix = ''): Record<string, string> =>
      Object.entries(o as Record<string, unknown>).reduce((acc, [k, v]) => (typeof v === 'string' ? { ...acc, [`${prefix}${k}`]: v } : { ...acc, ...flat(v, `${prefix}${k}.`) }), {})
    const holes = (v: string) => (v.match(/\{\{\w+\}\}/g) ?? []).sort().join(',')
    for (const [en, th] of [[enP, thP], [enS, thS], [enK, thK]] as const) {
      const [a, b] = [flat(en), flat(th)]
      const plural = (k: string) => k.replace(/_(one|other)$/, '')
      expect([...new Set(Object.keys(a).map(plural))].sort()).toEqual([...new Set(Object.keys(b).map(plural))].sort())
      for (const k of Object.keys(b)) {
        const twin = a[k] ?? a[`${plural(k)}_other`]
        expect(holes(b[k] as string), k).toBe(holes(twin as string))
      }
    }
    const shares = flat(enS)
    expect(shares['dialog.currency']).toBeUndefined()
    expect(shares['dialog.currencyHint']).toBeUndefined()
    expect(flat(enK)['form.costCurrency']).toBeUndefined()
    const { readFileSync, readdirSync, statSync } = await import('node:fs')
    const { join } = await import('node:path')
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : /\.tsx?$/.test(n) && !/\.test\./.test(n) && !dir.includes('locales') ? [join(dir, n)] : []))
    for (const file of walk(join(import.meta.dirname, '../..'))) {
      const text = readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/dialog\.currencyHint|['"`]form\.costCurrency|shares:dialog\.currency['"`]/)
    }
  })
})
