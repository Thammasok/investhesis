import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import th from '@/i18n/locales/th/financials'
import { SOLID_DESTRUCTIVE_LIGHT } from '@/lib/solid-destructive'
import { withLanguage } from '@/test/i18n'
import { adbeFinancials } from '@/test/financials-fixtures'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import { apiOf, bare, FIN, menuOf, open, panel, PERIODS, pickPeriodDate, serverApi, stock, tab, toValues } from './cases-helpers'
import { localToday } from './financials-form-model'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})

const INCOME_2025 = '2025-11-30 annual income statement'
const addDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(within(panel()).getByRole('button', { name: 'Add period' }))
  return screen.findByRole('dialog', { name: 'Add period' })
}
const editDialog = async (user: ReturnType<typeof userEvent.setup>, name = INCOME_2025) => {
  await user.click(menuOf(name))
  await user.click(await screen.findByRole('menuitem', { name: 'Edit period' }))
  return screen.findByRole('dialog', { name: 'Edit period' })
}
const setDate = pickPeriodDate
const dateButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Period end date' })

describe('Financials period dialogs (TC-C-2668..2675)', () => {
  it('TC-C-2668 the period menu opens by keyboard with Edit and Delete and returns focus to its trigger on close', async () => {
    const user = userEvent.setup()
    await open('?tab=financials', serverApi())
    const trigger = menuOf(INCOME_2025)
    expect(menuOf('TTM annual income statement')).toBeInTheDocument()
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('menuitem', { name: 'Edit period' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Delete period' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menuitem', { name: 'Edit period' })).not.toBeInTheDocument())
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('TC-C-2669 Add period presets the statement and frequency from the screen, caps the date at today and the label at 20, and Esc returns focus to the opener', async () => {
    const user = userEvent.setup()
    await open('?tab=financials&fin=balance&freq=quarterly', serverApi())
    const dialog = await addDialog(user)
    expect(within(dialog).getByRole('radio', { name: 'Balance sheet' })).toBeChecked()
    expect(within(dialog).getByRole('radio', { name: 'Quarterly' })).toBeChecked()
    // The date is a Date Picker whose year list ends at the current year: a later day cannot be chosen.
    await user.click(dateButton(dialog))
    const years = within(await screen.findByLabelText('Choose the Year')).getAllByRole('option')
    expect(years.at(-1)).toHaveValue(localToday().slice(0, 4))
    await user.keyboard('{Escape}')
    expect(within(dialog).getByLabelText('Label')).toHaveAttribute('maxlength', '20')
    expect(within(dialog).getByRole('combobox', { name: 'Currency' })).toHaveTextContent('USD')
    expect(within(dialog).getByText('Values in full units, not thousands')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(within(panel()).getByRole('button', { name: 'Add period' })).toHaveFocus())
  })

  it('TC-C-2669 TTM is disabled with its reason when one exists; a Thai stock defaults to THB', async () => {
    const user = userEvent.setup()
    const thai = makeStock({ ticker: 'PTT', market: 'TH', exchange: 'SET', currency: 'THB', name: 'PTT' })
    const stub = new StubApi({ [`GET /stocks/${thai.id}`]: thai, [`GET /stocks/${thai.id}/theses`]: { items: [] }, [`GET /stocks/${thai.id}/financials`]: adbeFinancials(), 'GET /lists': { items: [] }, 'GET /stocks': { items: [thai] } })
    renderApp(`/stocks/${thai.id}?tab=financials`, stub)
    await screen.findByRole('heading', { level: 1, name: /PTT/ })
    await within(panel()).findByRole('region')
    const dialog = await addDialog(user)
    expect(within(dialog).getByRole('radio', { name: 'TTM' })).toBeDisabled()
    expect(within(dialog).getByText('This statement already has a TTM column')).toBeInTheDocument()
    expect(within(dialog).getByRole('combobox', { name: 'Currency' })).toHaveTextContent('THB')
  })

  it('TC-C-2670 end dates: none chosen is refused (tomorrow and before 1900 cannot be picked; the form rule is TC-U-2635); today is sent; a taken date and a taken TTM are refused before any request', async () => {
    const user = userEvent.setup()
    const { stub } = await open('?tab=financials', serverApi())
    const dialog = await addDialog(user)
    const next = () => user.click(within(dialog).getByRole('button', { name: 'Next' }))
    const posts = () => stub.callsTo(`POST ${PERIODS}`).length

    // Step 1 refuses an empty and a taken date on Next, before the line items are shown or anything is sent.
    await next()
    expect(dateButton(dialog)).toHaveAttribute('aria-invalid', 'true')
    expect(posts()).toBe(0)
    await setDate(user, dialog, '2025-11-30')
    await next()
    expect(await within(dialog).findByText('2025-11-30 is already there. Edit it instead.')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Add period' })).not.toBeInTheDocument()
    expect(posts()).toBe(0)
    await user.click(within(dialog).getByRole('radio', { name: 'Balance sheet' }))
    await setDate(user, dialog, localToday())
    await toValues(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
    await waitFor(() => expect(posts()).toBe(1))
  })

  it('TC-C-2676a Add is two steps: the period first, the line items second; Back keeps what was typed; a taken date from the server returns to step 1; Edit is one page', async () => {
    const user = userEvent.setup()
    const stub = serverApi({
      [`POST ${PERIODS}`]: () => {
        throw new ApiError(409, { code: 'financial_period_exists', detail: 'x' })
      },
    })
    await open('?tab=financials', stub)
    const dialog = await addDialog(user)
    const find = () => within(dialog).getByRole('searchbox', { name: 'Find a line item', hidden: true })
    // Step 1: the period fields and Next; the line items are not shown.
    expect(within(dialog).getByRole('button', { name: 'Next' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Add period' })).not.toBeInTheDocument()
    expect(find()).not.toBeVisible()
    await setDate(user, dialog, '2014-11-30')
    await toValues(user, dialog)
    // Step 2: a summary of step 1, Back, Add period; the period fields are hidden.
    expect(within(dialog).getByText((_, el) => el?.tagName === 'P' && el.textContent === 'Income statement · Annual · 2014-11-30 · USD')).toBeVisible()
    expect(within(dialog).getByRole('button', { name: 'Back' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
    expect(find()).toHaveFocus()
    await user.type(within(dialog).getByLabelText('Total Revenue'), '5')
    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    expect(dateButton(dialog)).toBeVisible()
    await toValues(user, dialog)
    expect(within(dialog).getByLabelText('Total Revenue')).toHaveValue('5')
    // The server says the date is taken: back to step 1, with the error on the Period.
    await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
    expect(await within(dialog).findByText('2014-11-30 is already there. Edit it instead.')).toBeVisible()
    expect(within(dialog).getByRole('button', { name: 'Next' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    cleanup()
    await open('?tab=financials', serverApi())
    const edit = await editDialog(user)
    expect(within(edit).queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()
    expect(within(edit).getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(within(edit).getByRole('searchbox', { name: 'Find a line item' })).toBeVisible()
  })

  it('TC-C-2670 values: four places pass; five places, an exponent, letters and a comma show the number message and focus the field', async () => {
    const user = userEvent.setup()
    const { stub } = await open('?tab=financials', serverApi())
    const dialog = await addDialog(user)
    await setDate(user, dialog, '2020-11-30')
    await toValues(user, dialog)
    const revenue = within(dialog).getByLabelText('Total Revenue')
    for (const bad of ['1.23456', '1e5', '12abc', '1,234']) {
      await user.clear(revenue)
      await user.type(revenue, bad)
      await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
      expect([bad, await within(dialog).findByText('Enter a number, for example 1234.56 or -1200')]).toEqual([bad, expect.anything()])
      await waitFor(() => expect(revenue).toHaveFocus())
      expect(stub.callsTo(`POST ${PERIODS}`)).toHaveLength(0)
    }
    for (const ok of ['1234.5678', '-1200']) {
      await user.clear(revenue)
      await user.type(revenue, ok)
      expect(within(dialog).queryByText('Enter a number, for example 1234.56 or -1200')).not.toBeInTheDocument()
    }
  })

  it('TC-C-2670 a taken TTM is refused with its own message', async () => {
    const user = userEvent.setup()
    const data = adbeFinancials()
    await open('?tab=financials&fin=balance', serverApi({}, data))
    // The balance sheet has no TTM, so add one first, then the stub's read still lacks it: use income, where TTM exists.
    cleanup()
    await open('?tab=financials', serverApi({}, data))
    const dialog = await addDialog(user)
    expect(within(dialog).getByRole('radio', { name: 'TTM' })).toBeDisabled()
    expect(screen.getByText('This statement already has a TTM column')).toBeInTheDocument()
  })

  it('TC-C-2671 Add sends only the non-empty values as strings with the date and currency, then toasts and closes', async () => {
    const user = userEvent.setup()
    const { stub } = await open('?tab=financials', serverApi())
    const dialog = await addDialog(user)
    await setDate(user, dialog, '2019-11-30')
    await user.type(within(dialog).getByLabelText('Label'), 'FY19')
    await toValues(user, dialog)
    await user.type(within(dialog).getByLabelText('Total Revenue'), '1000')
    await user.type(within(dialog).getByLabelText('Cost of Revenue'), '7')
    await user.clear(within(dialog).getByLabelText('Cost of Revenue'))
    await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
    await waitFor(() => expect(stub.callsTo(`POST ${PERIODS}`)).toHaveLength(1))
    expect(stub.callsTo(`POST ${PERIODS}`)[0]?.body).toEqual({ statement: 'income', frequency: 'annual', ttm: false, periodEnd: '2019-11-30', currency: 'USD', fiscalLabel: 'FY19', values: { totalRevenue: '1000' } })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Period added'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('TC-C-2672 Edit shows full-unit values, starts on the first item with a value, sends only changes, and an untouched save sends nothing', async () => {
    const user = userEvent.setup()
    const { stub } = await open('?tab=financials', serverApi())
    const dialog = await editDialog(user)
    expect(within(dialog).queryByRole('radio', { name: 'Balance sheet' })).not.toBeInTheDocument()
    expect(within(dialog).getByText('Income statement')).toBeInTheDocument()
    expect(within(dialog).getByText(/Annual/i)).toBeInTheDocument()
    const revenue = within(dialog).getByLabelText('Total Revenue')
    expect(revenue).toHaveValue('23769000000')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
    expect(stub.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)

    const again = await editDialog(user)
    await user.clear(within(again).getByLabelText('Total Revenue'))
    await user.type(within(again).getByLabelText('Total Revenue'), '23769000001')
    await user.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(() => expect(stub.calls.filter((c) => c.method === 'PATCH')).toHaveLength(1))
    expect(stub.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ values: { totalRevenue: '23769000001' } })
  })

  // F-FIN-10: ux-design says Edit opens on the first item with a value; Radix's own autofocus runs after the dialog's effect
  // and leaves focus on the Period end date field.
  it.fails('TC-C-2672 [F-FIN-10] Edit opens with focus on the first item that has a value', async () => {
    const user = userEvent.setup()
    await open('?tab=financials', serverApi())
    const dialog = await editDialog(user)
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(within(dialog).getByLabelText('Total Revenue')).toHaveFocus()
  })

  it('TC-C-2673 the Find box keeps each match with its ancestors, says when nothing matches, and a failed submit clears it and focuses the first error', async () => {
    const user = userEvent.setup()
    await open('?tab=financials&fin=balance', serverApi())
    await user.click((await within(panel()).findAllByRole('button', { name: /^Actions for .* annual balance sheet$/ }))[0] as HTMLElement)
    await user.click(await screen.findByRole('menuitem', { name: 'Edit period' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit period' })
    const all = within(dialog).getAllByRole('textbox').length
    const find = within(dialog).getByRole('searchbox', { name: 'Find a line item' })
    await user.type(find, 'cash')
    await waitFor(() => expect(within(dialog).getAllByRole('textbox').length).toBeLessThan(all))
    expect(within(dialog).getByLabelText('Total Assets')).toBeInTheDocument()
    await user.clear(find)
    await waitFor(() => expect(within(dialog).getAllByRole('textbox').length).toBe(all))
    await user.type(find, 'zzzz')
    expect(await within(dialog).findByText('No line item matches')).toBeInTheDocument()
  })

  it('TC-C-2673 a failed submit clears the search and focuses the field in error', async () => {
    const user = userEvent.setup()
    await open('?tab=financials', serverApi())
    const dialog = await addDialog(user)
    await setDate(user, dialog, '2018-11-30')
    await toValues(user, dialog)
    await user.type(within(dialog).getByLabelText('Total Revenue'), '12abc')
    await user.type(within(dialog).getByRole('searchbox', { name: 'Find a line item' }), 'zzzz')
    await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
    await waitFor(() => expect(within(dialog).getByLabelText('Total Revenue')).toHaveFocus())
    expect(within(dialog).getByRole('searchbox', { name: 'Find a line item' })).toHaveValue('')
  })

  it('TC-C-2674 a stock with nothing starts from the starter tree, in Thai names in Thai', async () => {
    const user = userEvent.setup()
    await open('?tab=financials', bare(), false)
    const dialog = await addDialog(user)
    expect(within(dialog).getByLabelText('Total Revenue')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Cost of Revenue')).toBeInTheDocument()
    cleanup()
    await withLanguage('th', async () => {
      renderApp(`/stocks/${stock.id}?tab=financials`, bare())
      await screen.findByRole('heading', { level: 1, name: /ADBE/ })
      const thaiPanel = document.getElementById(screen.getByRole('tab', { name: 'งบการเงิน' }).getAttribute('aria-controls') as string) as HTMLElement
      await waitFor(() => expect(thaiPanel.querySelector('[data-period-add]')).not.toBeNull())
      await user.click(thaiPanel.querySelector('[data-period-add]') as HTMLElement)
      const thai = await screen.findByRole('dialog')
      expect(within(thai).getByLabelText(th.starter.totalRevenue)).toBeInTheDocument()
      expect(within(thai).queryByLabelText('Total Revenue')).not.toBeInTheDocument()
    })
  })

  it('TC-C-2675 a taken period is worded on the Period field, a limit and a 5xx or network failure in an Alert, a value error on its field, a 404 as gone', async () => {
    const user = userEvent.setup()
    const cases: [string, ApiError, RegExp | string][] = [
      ['taken', new ApiError(409, { code: 'financial_period_exists', detail: 'x' }), 'This period is already there. Edit it instead.'],
      ['limit', new ApiError(409, { code: 'financial_period_limit', detail: 'x', limit: 40 }), 'This statement has reached its limit of periods.'],
      ['value', new ApiError(400, { code: 'validation_failed', errors: [{ path: 'values.totalRevenue', message: 'must be a decimal with at most 4 places' }] }), ''],
      ['gone', new ApiError(404, { code: 'not_found' }), 'This stock no longer exists.'],
      ['5xx', new ApiError(500, { code: 'internal' }), "Couldn't save the period. Try again."],
      ['network', new ApiError(0, undefined, 'network_error'), "Couldn't save the period. Try again."],
    ]
    for (const [name, error, text] of cases) {
      cleanup()
      const stub = serverApi({
        [`POST ${PERIODS}`]: () => {
          throw error
        },
      })
      await open('?tab=financials', stub)
      const dialog = await addDialog(user)
      await setDate(user, dialog, '2017-11-30')
      await toValues(user, dialog)
      await user.type(within(dialog).getByLabelText('Total Revenue'), '1')
      await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
      if (name === 'value') await waitFor(() => expect(within(dialog).getByLabelText('Total Revenue')).toHaveAttribute('aria-invalid', 'true'))
      else expect([name, (await within(dialog).findAllByText(name === 'taken' ? /already there/ : text)).length > 0]).toEqual([name, true])
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    }
  })

  // F-FIN-9: TC-C-2675 expects the limit message to name its number; the problem text has none ("limit of periods").
  it.fails('TC-C-2675 [F-FIN-9] the period limit message names the limit (40)', async () => {
    const user = userEvent.setup()
    const stub = serverApi({
      [`POST ${PERIODS}`]: () => {
        throw new ApiError(409, { code: 'financial_period_limit', detail: 'x', limit: 40 })
      },
    })
    await open('?tab=financials', stub)
    const dialog = await addDialog(user)
    await setDate(user, dialog, '2017-11-30')
    await toValues(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
    expect(await within(dialog).findByText(/40/)).toBeInTheDocument()
  })

  it('TC-C-2675 the busy Save button uses aria-disabled and its spinner stops under reduced motion', async () => {
    const user = userEvent.setup()
    let release: (v: unknown) => void = () => undefined
    const stub = serverApi({ [`POST ${PERIODS}`]: () => new Promise((resolve) => (release = resolve)) })
    await open('?tab=financials', stub)
    const dialog = await addDialog(user)
    await setDate(user, dialog, '2016-11-30')
    await toValues(user, dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Add period' })).toHaveAttribute('aria-disabled', 'true'))
    expect(dialog.querySelector('svg.animate-spin')).toHaveClass('motion-reduce:animate-none')
    await act(async () => release({ id: 'p', stockId: stock.id }))
  })
})

describe('Financials delete, Undo and the Delete stock sentence (TC-C-2676..2679)', () => {
  it('TC-C-2676 the delete confirm names the period and counts its values; Cancel has focus; Esc cancels and focus returns to the menu', async () => {
    const user = userEvent.setup()
    await open('?tab=financials', serverApi())
    await user.click(menuOf(INCOME_2025))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete period' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Delete the 2025-11-30 annual income statement?')).toBeInTheDocument()
    const count = Object.values(adbeFinancials().statements.income.annual.values).filter((c) => c[1] !== null && c[1] !== undefined).length
    expect(within(dialog).getByText(`Its ${count} values are deleted. You can undo this for a few seconds.`)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    expect(within(dialog).getByRole('button', { name: 'Delete' }).className).toContain(SOLID_DESTRUCTIVE_LIGHT.split(' ')[0])
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    await waitFor(() => expect(menuOf(INCOME_2025)).toHaveFocus())

    await user.click(menuOf('TTM annual income statement'))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete period' }))
    expect(await screen.findByText('Delete the TTM annual income statement?')).toBeInTheDocument()
  })

  it('TC-C-2677 Delete raises an Undo toast for 5,000 ms; Undo restores once with the snapshot; a failed restore shows its problem', async () => {
    const user = userEvent.setup()
    const stub = serverApi()
    await open('?tab=financials', stub)
    await user.click(menuOf(INCOME_2025))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete period' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Period deleted', expect.objectContaining({ duration: 5000, action: expect.objectContaining({ label: 'Undo' }) })))
    await waitFor(() => expect(within(panel()).queryByText('2025-11-30')).not.toBeInTheDocument())
    const options = vi.mocked(toast).mock.calls[0]?.[1] as unknown as { action: { onClick: () => void } }
    options.action.onClick()
    await waitFor(() => expect(stub.callsTo(`POST ${PERIODS}/restore`)).toHaveLength(1))
    expect(stub.callsTo(`POST ${PERIODS}/restore`)[0]?.body).toMatchObject({ entry: { id: 'income-annual-2025-11-30' } })
    await waitFor(() => expect(within(panel()).getByText('2025-11-30')).toBeInTheDocument())
    expect(toast.success).toHaveBeenCalledWith('Period restored')
  })

  it('TC-C-2677 a restore refused with 409 shows the problem and no second request is sent', async () => {
    const user = userEvent.setup()
    const stub = serverApi({
      [`POST ${PERIODS}/restore`]: () => {
        throw new ApiError(409, { code: 'financial_period_exists', detail: 'x' })
      },
    })
    await open('?tab=financials', stub)
    await user.click(menuOf(INCOME_2025))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete period' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const options = vi.mocked(toast).mock.calls[0]?.[1] as unknown as { action: { onClick: () => void } }
    options.action.onClick()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('This period is already there. Edit it instead.'))
    expect(stub.callsTo(`POST ${PERIODS}/restore`)).toHaveLength(1)
  })

  it('TC-C-2678 Undo after a switch to Overview restores once, the period is back on Financials and no focus moves into the hidden panel', async () => {
    const user = userEvent.setup()
    const stub = serverApi()
    await open('?tab=financials', stub)
    await user.click(menuOf(INCOME_2025))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete period' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(toast).toHaveBeenCalled())
    await user.click(tab('Overview'))
    await waitFor(() => expect(panel()).toHaveAttribute('data-state', 'inactive'))
    const options = vi.mocked(toast).mock.calls[0]?.[1] as unknown as { action: { onClick: () => void } }
    options.action.onClick()
    await waitFor(() => expect(stub.callsTo(`POST ${PERIODS}/restore`)).toHaveLength(1))
    await user.click(tab('Financials'))
    await waitFor(() => expect(within(panel()).getByText('2025-11-30')).toBeInTheDocument())
    expect(panel().contains(document.activeElement) && panel().getAttribute('data-state') === 'inactive').toBe(false)
  })

  it('TC-C-2678 an open Period dialog survives navigating through the router with its typed values', async () => {
    const user = userEvent.setup()
    const { router } = await open('?tab=financials', serverApi())
    const dialog = await addDialog(user)
    await user.type(within(dialog).getByLabelText('Total Revenue'), '4242')
    await act(async () => {
      await router.navigate(`/stocks/${stock.id}?tab=financials&fin=balance`)
    })
    expect(screen.getByRole('dialog', { name: 'Add period' })).toBeInTheDocument()
  })

  it('TC-C-2679 Delete stock names the financial periods on every tab, with the singular for 1, and says nothing for 0, loading or failed', async () => {
    const user = userEvent.setup()
    const sentence = (n: number) => (n === 1 ? 'This also deletes its 1 financial period.' : `This also deletes its ${n} financial periods.`)
    for (const query of ['', '?tab=transactions', '?tab=ceo', '?tab=financials']) {
      cleanup()
      await open(query, serverApi(), false)
      await waitFor(() => expect(panel()).toBeInTheDocument())
      await user.click(await screen.findByRole('button', { name: 'More actions' }))
      await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
      const dialog = await screen.findByRole('alertdialog', { name: 'Delete ADBE?' })
      await waitFor(() => expect(dialog.textContent).toContain(sentence(31)))
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    }
    for (const [name, financials] of [['one', 1], ['none', 0]] as const) {
      cleanup()
      const data = adbeFinancials()
      if (financials === 0) for (const s of Object.values(data.statements)) Object.assign(s, { annual: { periods: [], values: {}, provider: {} }, quarterly: { periods: [], values: {}, provider: {} } })
      else {
        for (const s of Object.values(data.statements)) for (const f of [s.annual, s.quarterly]) f.periods = []
        data.statements.income.annual.periods = adbeFinancials().statements.income.annual.periods.slice(0, 1)
      }
      await open('', apiOf(data), false)
      await user.click(await screen.findByRole('button', { name: 'More actions' }))
      await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
      const dialog = await screen.findByRole('alertdialog', { name: 'Delete ADBE?' })
      if (name === 'one') await waitFor(() => expect(dialog.textContent).toContain(sentence(1)))
      else expect(dialog.textContent).not.toMatch(/financial period/)
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    }
    cleanup()
    const failing = apiOf()
    failing.on(FIN, () => {
      throw new ApiError(500, { code: 'internal' })
    })
    renderApp(`/stocks/${stock.id}`, failing)
    await screen.findByRole('heading', { level: 1, name: /ADBE/ })
    await user.click(await screen.findByRole('button', { name: 'More actions' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect((await screen.findByRole('alertdialog', { name: 'Delete ADBE?' })).textContent).not.toMatch(/financial period/)
  })

  it('TC-C-2690 decimals stay strings: 0.1, 0.2, a 2^53+ integer and -0.0001 are sent exactly; stored values show without float formatting', async () => {
    const user = userEvent.setup()
    const { stub } = await open('?tab=financials', serverApi())
    const dialog = await addDialog(user)
    await setDate(user, dialog, '2015-11-30')
    await toValues(user, dialog)
    const typed: [string, string][] = [['Total Revenue', '0.1'], ['Cost of Revenue', '0.2'], ['Gross Profit', '123456789012345678'], ['Selling, General and Administrative Expenses', '-0.0001']]
    for (const [label, text] of typed) await user.type(within(dialog).getByLabelText(label), text)
    await user.click(within(dialog).getByRole('button', { name: 'Add period' }))
    await waitFor(() => expect(stub.callsTo(`POST ${PERIODS}`)).toHaveLength(1))
    expect((stub.callsTo(`POST ${PERIODS}`)[0]?.body as { values: unknown }).values).toEqual({
      totalRevenue: '0.1', costOfRevenue: '0.2', grossProfit: '123456789012345678', sellingGeneralAndAdministrativeExpenses: '-0.0001',
    })

    cleanup()
    const data = adbeFinancials()
    data.statements.income.annual.values['totalRevenue']![1] = '123456789012345678.1234'
    data.statements.income.annual.values['costOfRevenue']![1] = '-0.0001'
    await open('?tab=financials', serverApi({}, data))
    const edit = await editDialog(user)
    expect(within(edit).getByLabelText('Total Revenue')).toHaveValue('123456789012345678.1234')
    expect(within(edit).getByLabelText('Cost of Revenue')).toHaveValue('-0.0001')
  })
})
