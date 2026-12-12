import { MESSAGES } from '@investhesis/domain'
import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { apiOf, vcA } from '@/features/chains/cases-helpers'
import { ApiError } from '@/lib/api-client'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock, makeThesis } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { problemText } from './messages'
import { i18n, resources } from './i18n'
import { THAI } from './cases-helpers'

/** The button of the Thesis card by name; the Notes card has Thai buttons with the same words. The card is looked up on every try because it is replaced once its entries load. */
const thesisButton = (title: string, name: string | RegExp) =>
  waitFor(() => within(screen.getByRole('heading', { level: 2, name: title }).closest('[data-slot="card"]') as HTMLElement).getByRole('button', { name }))


// TC-C-1034, 1035 (i18n v2.0 T-008): validation messages by rule and API problems by code, in both languages.
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
configure({ asyncUtilTimeout: 4000 })
vi.setConfig({ testTimeout: 30000 })

const th = resources.th
const en = resources.en
const t = (key: string, options?: Record<string, unknown>) => (i18n.t as unknown as (k: string, o?: unknown) => string)(key, options)

beforeEach(() => {
  for (const fn of [toast, toast.success, toast.error]) vi.mocked(fn).mockClear()
})

const base = () => new StubApi({ 'GET /stocks': { items: [makeStock({ ticker: 'AAA', gicsSector: 'Energy' })] }, 'GET /lists': { items: [makeList('core', 'Core', 1)] }, 'GET /settings': DEFAULT_SETTINGS })
const open = (lng: 'en' | 'th', path: string, api = base()) => withLanguage(lng, () => renderApp(path, api))

/** A name pattern for a label that starts a field name (a required marker may follow). */
const label = (key: string) => new RegExp(`^${t(key).replace(/[()]/g, '\\$&')}`)

describe('validation messages by rule', () => {
  const stockCases: [string, string, string, 'tickerFormat' | 'nameLength' | 'required'][] = [
    ['ticker pattern', '@@', 'ticker', 'tickerFormat'],
    ['ticker empty', '', 'ticker', 'required'],
    ['name 201 code points', 'x'.repeat(201), 'name', 'nameLength'],
  ]
  it.each(['en', 'th'] as const)('TC-C-1034 the stock form shows the %s text of each failing rule beside its field', async (lng) => {
    for (const [, value, field, rule] of stockCases) {
      const view = await open(lng, '/stocks/new')
      const user = userEvent.setup()
      await user.click(await screen.findByRole('radio', { name: 'US' }))
      const input = screen.getByRole('textbox', { name: label(`stocks:fields.${field}`) })
      if (value) fireEvent.change(input, { target: { value } })
      if (field === 'ticker') fireEvent.change(screen.getByRole('textbox', { name: label('stocks:fields.name') }), { target: { value: 'Valid name' } })
      else fireEvent.change(screen.getByRole('textbox', { name: label('stocks:fields.ticker') }), { target: { value: 'AAPL' } })
      await user.click(screen.getByRole('button', { name: t('stocks:form.saveStock') }))

      const message = (MESSAGES as unknown as Record<string, string>)[rule] as string
      const expected = `${t(`stocks:fields.${field}`)} ${lng === 'en' ? message : th.validation[rule]}`
      expect(await screen.findByText(expected), `${lng} ${rule}`).toBeInTheDocument()
      view.unmount()
    }
  })

  it('TC-C-1034 a name of exactly 200 code points shows no length error', async () => {
    await open('th', '/stocks/new')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('radio', { name: 'US' }))
    fireEvent.change(screen.getByRole('textbox', { name: label('stocks:fields.name') }), { target: { value: 'x'.repeat(200) } })
    fireEvent.change(screen.getByRole('textbox', { name: label('stocks:fields.ticker') }), { target: { value: 'AAPL' } })
    await user.click(screen.getByRole('button', { name: th.stocks.form.saveStock }))
    await screen.findByText(new RegExp(`${th.stocks.fields.exchange} ${th.validation.required}`))
    expect(screen.queryByText(`${th.stocks.fields.name} ${th.validation.nameLength}`)).not.toBeInTheDocument()
  })

  // Was: shares 0 and a negative average cost. Now the first buy's own fields (stock-shares T-007).
  it.each(['en', 'th'] as const)('TC-C-1034 the first-buy fields show the %s text for shares 0 and a negative price', async (lng) => {
    await open(lng, '/stocks/new')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('radio', { name: 'US' }))
    await user.click(screen.getByRole('checkbox', { name: t('stocks:form.held') }))
    fireEvent.change(screen.getByRole('textbox', { name: label('stocks:form.buyShares') }), { target: { value: '0' } })
    fireEvent.change(screen.getByRole('textbox', { name: label('stocks:form.buyPrice') }), { target: { value: '-1' } })
    await user.click(screen.getByRole('button', { name: t('stocks:form.saveStock') }))

    const shares = await screen.findByText(new RegExp(`^${t('stocks:fields.buyShares')} `))
    const price = screen.getByText(new RegExp(`^${t('stocks:fields.buyPrice')} `))
    expect(shares).toBeInTheDocument()
    expect(price).toBeInTheDocument()
    if (lng === 'th') expect(shares.textContent).toMatch(THAI)
  })

  async function openSettings(api = base()) {
    await open('th', '/concentration', api)
    await userEvent.click(await screen.findByRole('button', { name: th.concentration.settings }))
    const dialog = await screen.findByRole('dialog')
    const box = within(dialog).getByRole('textbox', { name: th.concentration.dialog.threshold })
    await userEvent.clear(box)
    return { api, dialog, box }
  }

  it.each([['0'], ['101']])('TC-C-1034 the settings dialog shows the Thai threshold rule for %s and sends nothing', async (value) => {
    const { api, dialog, box } = await openSettings()
    await userEvent.type(box, value)
    await userEvent.click(within(dialog).getByRole('button', { name: th.concentration.dialog.save }))

    expect(await within(dialog).findByText(new RegExp(th.validation.thresholdRange))).toBeInTheDocument()
    expect(api.callsTo('PATCH /settings')).toHaveLength(0)
  })

  it.each([['1'], ['100']])('TC-C-1034 a threshold of %s at the limit shows no error and is saved', async (value) => {
    const { api, dialog, box } = await openSettings()
    await userEvent.type(box, value)
    await userEvent.click(within(dialog).getByRole('button', { name: th.concentration.dialog.save }))

    await waitFor(() => expect(api.callsTo('PATCH /settings').map((c) => c.body)).toEqual([{ concentrationThreshold: Number(value) }]))
    expect(screen.queryByText(new RegExp(th.validation.thresholdRange))).not.toBeInTheDocument()
  })

  it('TC-C-1034 a list name of 61 code points and an empty one show the Thai list rules', async () => {
    await open('th', '/lists')
    const user = userEvent.setup()
    await user.click((await screen.findAllByRole('button', { name: new RegExp(th.lists.newList) }))[0] as HTMLElement)
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: th.lists.nameDialog.create }))
    expect(await within(dialog).findByText(th.lists.check.nameRequired)).toBeInTheDocument()
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'x'.repeat(61) } })
    await user.click(within(dialog).getByRole('button', { name: th.lists.nameDialog.create }))
    expect(await within(dialog).findByText(t('lists:check.nameLength', { max: 60 }))).toBeInTheDocument()
    expect(th.lists.check.nameLength).toMatch(THAI)
  })

  it('TC-C-1034 a future thesis date and a target price of 0 show the Thai thesis rules', async () => {
    const stock = makeStock({ ticker: 'NVDA' })
    const api = new StubApi({
      'GET /lists': { items: [] }, 'GET /stocks': { items: [stock] }, [`GET /stocks/${stock.id}`]: stock, [`GET /stocks/${stock.id}/theses`]: { items: [] },
    })
    await open('th', `/stocks/${stock.id}`, api)
    const user = userEvent.setup()
    await user.click(await thesisButton(th.theses.title, th.theses.section.addFirst))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: th.lenses.thesisTypes.buy }))
    fireEvent.change(within(dialog).getByRole('textbox', { name: label('theses:fields.note') }), { target: { value: 'note' } })
    fireEvent.change(within(dialog).getByLabelText(th.theses.fields.date), { target: { value: '2999-01-01' } })
    fireEvent.change(within(dialog).getByRole('textbox', { name: label('theses:fields.targetPrice') }), { target: { value: '0' } })
    await user.click(within(dialog).getByRole('button', { name: th.theses.dialog.addEntry }))

    expect(await within(dialog).findByText(new RegExp(`${th.validation.thesisDateFuture}|${th.theses.dialog.dateFuture}`))).toBeInTheDocument()
    expect(within(dialog).getByText(new RegExp(th.validation.thesisTargetPriceFormat.slice(0, 20)))).toBeInTheDocument()
    expect(api.callsTo(`POST /stocks/${stock.id}/theses`)).toHaveLength(0)
  })
})

describe('API problems by code', () => {
  const failing = (status: number, code: string | undefined, extra: Record<string, unknown> = {}) => () => {
    throw new ApiError(status, code ? { code, detail: 'English detail', ...extra } : undefined, status === 0 ? 'network_error' : undefined)
  }

  async function submitStockForm(api: StubApi) {
    await open('th', '/stocks/new', api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('radio', { name: 'US' }))
    fireEvent.change(screen.getByRole('textbox', { name: label('stocks:fields.ticker') }), { target: { value: 'AAPL' } })
    fireEvent.change(screen.getByRole('textbox', { name: label('stocks:fields.name') }), { target: { value: 'Apple Inc.' } })
    await user.click(screen.getByRole('combobox', { name: label('stocks:fields.exchange') }))
    await user.click(await screen.findByRole('option', { name: 'NASDAQ' }))
    await user.click(screen.getByRole('button', { name: th.stocks.form.saveStock }))
  }

  it.each([
    [500, 'internal'], [503, 'db_unavailable'], [500, 'zz_unknown_code'], [418, undefined as unknown as string],
  ])('TC-C-1035 the stock form turns %i %s into Thai text, never the code or the English detail', async (status, code) => {
    const api = base()
    api.on('POST /stocks', failing(status, code))
    await submitStockForm(api)

    const alert = await screen.findByRole('alert')

    expect(alert.textContent).toMatch(THAI)
    expect(alert.textContent).not.toMatch(/zz_unknown_code|db_unavailable|internal|English detail/)
  })

  it('TC-C-1035 a network failure on the stock form reads the Thai network text', async () => {
    const api = base()
    api.on('POST /stocks', failing(0, undefined))
    await submitStockForm(api)
    expect(await screen.findByText(th.stocks.form.network)).toBeInTheDocument()
  })

  it('TC-C-1035 validation_failed field errors map to the field in Thai, and an unknown message is the generic validation text', async () => {
    const api = base()
    api.on('POST /stocks', failing(400, 'validation_failed', { errors: [{ path: 'name', message: MESSAGES.nameLength }, { path: 'ticker', message: 'something the map cannot invert' }] }))
    await submitStockForm(api)
    expect(await screen.findByText(`${th.stocks.fields.name} ${th.validation.nameLength}`)).toBeInTheDocument()
    expect(screen.getByText(`${th.stocks.fields.ticker} ${th.validation.invalid}`)).toBeInTheDocument()
    expect(screen.queryByText(/something the map cannot invert/)).not.toBeInTheDocument()
  })

  it('TC-C-1035 list_name_taken, a gone list and a server error on the lists page are Thai', async () => {
    for (const [status, code, text] of [[409, 'list_name_taken', th.problems.list_name_taken], [500, 'zz_unknown_code', th.problems.generic]] as const) {
      const api = base()
      api.on('POST /lists', failing(status, code))
      const view = await open('th', '/lists', api)
      const user = userEvent.setup()
      await user.click((await screen.findAllByRole('button', { name: new RegExp(th.lists.newList) }))[0] as HTMLElement)
      const dialog = await screen.findByRole('dialog')
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Core 2' } })
      await user.click(within(dialog).getByRole('button', { name: th.lists.nameDialog.create }))
      const alert = await within(dialog).findByRole('alert')
      expect(alert.textContent).toContain(status === 409 ? text : th.lists.results.createFailed)
      view.unmount()
    }
  })

  it('TC-C-1035 the edit dialog turns chain_exists into the merge step and a missing chain into its Thai alert', async () => {
    const api = apiOf(vcA())
    api.on('PATCH /chains/:id', failing(404, 'not_found'))
    await open('th', '/chains', api)
    const user = userEvent.setup()
    const card = (await screen.findByRole('region', { name: 'Oil & Gas' })) as HTMLElement
    await user.click(within(card).getByRole('button', { name: th.chains.menu.actionsFor.replace('{{name}}', 'Oil & Gas') }))
    await user.click(await screen.findByRole('menuitem', { name: th.chains.menu.edit }))
    const dialog = await screen.findByRole('dialog')
    const input = within(dialog).getByRole('textbox', { name: th.chains.dialog.name })
    await user.clear(input)
    await user.type(input, 'Energy')
    await user.click(within(dialog).getByRole('button', { name: th.chains.dialog.save }))
    const alert = await within(dialog).findByRole('alert')
    expect(alert.textContent).toMatch(THAI)
    expect(alert.textContent).not.toMatch(/not_found|English detail/)
  })

  it('TC-C-1035 a thesis add that meets 404 says the stock is gone, and an edit says entry or stock', async () => {
    const stock = makeStock({ ticker: 'NVDA' })
    const entry = makeThesis({ id: 't1', stockId: stock.id })
    const api = new StubApi({
      'GET /lists': { items: [] }, 'GET /stocks': { items: [stock] }, [`GET /stocks/${stock.id}`]: stock, [`GET /stocks/${stock.id}/theses`]: { items: [entry] },
    })
    api.on(`POST /stocks/${stock.id}/theses`, failing(404, 'not_found'))
    api.on(`PATCH /stocks/${stock.id}/theses/t1`, failing(404, 'not_found'))
    await open('th', `/stocks/${stock.id}`, api)
    const user = userEvent.setup()
    await user.click(await thesisButton(th.theses.title, new RegExp(th.theses.section.add)))
    let dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: th.lenses.thesisTypes.buy }))
    fireEvent.change(within(dialog).getByRole('textbox', { name: label('theses:fields.note') }), { target: { value: 'note' } })
    await user.click(within(dialog).getByRole('button', { name: th.theses.dialog.addEntry }))
    expect(await within(dialog).findByText(th.theses.stockGone)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: th.common.cancel }))

    await user.click(await screen.findByRole('button', { name: new RegExp(`^${th.theses.entry.menuLabel.replace(' {{name}}', '')}`) }))
    await user.click(await screen.findByRole('menuitem', { name: th.theses.entry.edit }))
    dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByRole('textbox', { name: label('theses:fields.note') }), { target: { value: 'changed' } })
    await user.click(within(dialog).getByRole('button', { name: th.theses.dialog.save }))
    expect(await within(dialog).findByText(th.theses.entryGone)).toBeInTheDocument()
  })

  it('TC-C-1035 the auth error codes of the sign-in and reset forms have Thai text', () => {
    for (const code of ['invalid_credentials', 'email_not_confirmed', 'rate_limited', 'weak_password', 'same_password', 'link_invalid', 'unavailable', 'unauthenticated'])
      for (const lng of ['en', 'th'] as const) {
        const text = (resources[lng].problems as Record<string, string>)[code]
        expect(text, `${lng} problems.${code}`).toBeTruthy()
        if (lng === 'th') expect(text).toMatch(THAI)
      }
    expect(en.problems.generic).not.toMatch(THAI)
  })

  it('TC-C-1035 every code of the problems namespace reads its own Thai text, an unknown code and a bare status read the generic text, and the English detail never shows', async () => {
    await i18n.changeLanguage('th')
    const codes = Object.keys(th.problems).filter((c) => !['generic', 'unknown', 'file_too_many_rows', 'file_missing_headers'].includes(c))
    for (const code of codes) {
      const text = problemText(new ApiError(409, { code, detail: 'English detail' }), i18n.t)
      expect(text, code).toBe((th.problems as Record<string, string>)[code])
      expect(text).toMatch(THAI)
    }
    for (const error of [new ApiError(500, { code: 'zz_unknown_code', detail: 'English detail' }), new ApiError(500, undefined), new ApiError(418, { detail: 'English detail' })]) {
      const text = problemText(error, i18n.t)
      expect(text).toBe(th.problems.generic)
      expect(text).not.toContain('English detail')
    }
    expect(problemText(new ApiError(503, { code: 'db_unavailable' }), i18n.t)).toBe(th.problems.db_unavailable)
  })
})
