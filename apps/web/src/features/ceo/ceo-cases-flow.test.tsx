import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { checkValues, createBody, patchBody, valuesFromStock } from '@/features/stocks/stock-form-model'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'
import { ceoServer, stock } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T12:00:00') })
})
afterEach(() => vi.useRealTimers())

const heading = () => screen.getByRole('heading', { level: 2, name: 'CEO history' }).closest('[data-slot="card"]') as HTMLElement
const current = () => within(heading()).getByText(/^Current: /).textContent
const pick = async (dialog: HTMLElement, label: string) => {
  await userEvent.click(within(dialog).getByRole('combobox', { name: 'Style' }))
  await userEvent.click(await screen.findByRole('option', { name: label }))
}
async function addYear(year: string, name: string, style: string) {
  await userEvent.click((await screen.findAllByRole('button', { name: 'Add year' }))[0]!)
  const dialog = await screen.findByRole('dialog', { name: 'Add CEO year · NVDA' })
  const box = within(dialog).getByRole('textbox', { name: 'Year' })
  await userEvent.clear(box)
  await userEvent.type(box, year)
  await userEvent.type(within(dialog).getByRole('textbox', { name: 'CEO name' }), name)
  await pick(dialog, style)
  await userEvent.click(within(dialog).getByRole('button', { name: 'Add year' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
}

describe('CEO flows that change the current style', () => {
  it('TC-C-2474 after a save focus is on that row\'s Edit button, found by data-ceo-edit after the re-read', async () => {
    const server = ceoServer()
    renderApp(`/stocks/${stock.id}`, server.api)
    await addYear('2025', 'New Boss', 'Operator')
    const edit = await screen.findByRole('button', { name: 'Edit 2025 CEO entry' })
    await waitFor(() => expect(edit).toHaveFocus())
    expect(edit).toHaveAttribute('data-ceo-edit')
    expect(document.body).not.toHaveFocus()
  })

  it('TC-C-2475 a later year changes the heading, an older one does not, an edit and a delete follow, Undo restores', async () => {
    const server = ceoServer()
    // the stub's stock reads follow the rows, like the API's derived ceoStyle
    const derive = () => ({ ...stock, ceoStyle: server.rows()[0]?.style ?? null })
    server.api.on('GET /stocks', () => ({ items: [derive()] }))
    server.api.on(`GET /stocks/${stock.id}`, () => derive())
    const { router } = renderApp(`/stocks/${stock.id}`, server.api)
    expect(await screen.findByText('Current: Turnaround · 3 years')).toBeInTheDocument()

    await addYear('2025', 'New Boss', 'Operator')
    expect(await screen.findByText('Current: Operator · 4 years')).toBeInTheDocument()
    await addYear('2010', 'Old Boss', 'Visionary')
    await screen.findByText('Current: Operator · 5 years')
    expect(current()).toBe('Current: Operator · 5 years')

    await userEvent.click(screen.getByRole('button', { name: 'Edit 2025 CEO entry' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit CEO year · NVDA' })
    await pick(dialog, 'Other')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Current: Other · 5 years')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Delete 2025 CEO entry' }))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Current: Turnaround · 4 years')).toBeInTheDocument()
    const undo = vi.mocked(toast).mock.calls.find((c) => c[0] === 'Entry deleted') as unknown as [string, { action: { onClick: () => void } }]
    undo[1].action.onClick()
    expect(await screen.findByText('Current: Other · 5 years')).toBeInTheDocument()

    // back on the list, the stock carries the style the rows give it
    await router.navigate('/stocks?ceoStyle=other')
    await waitFor(() => expect(document.querySelectorAll('table tbody a[href="/stocks/s-NVDA"]').length).toBeGreaterThan(0))
  })
})

describe('the CEO style is read-only on a stock (TC-C-2483, 2490, 2491)', () => {
  it('TC-C-2483 makeStock defaults ceoStyle to null and the stock form builds no ceoStyle', () => {
    const s = makeStock({ ticker: 'ZZZ' })
    expect(s.ceoStyle).toBeNull()
    const withStyle = makeStock({ ticker: 'ZZZ', ceoStyle: 'operator' })
    const values = valuesFromStock(withStyle)
    expect(Object.keys(values)).not.toContain('ceoStyle')
    const checked = checkValues(values, '2026-12-10')
    expect(checked.ok).toBe(true)
    if (!checked.ok) return
    expect(Object.keys(createBody(checked.input, values, true))).not.toContain('ceoStyle')
    expect(Object.keys(patchBody(checked.input, { ...values, name: 'Renamed' }, withStyle))).not.toContain('ceoStyle')
  })

  it('TC-C-2483 neither Add stock nor Edit stock shows a CEO style field', async () => {
    const api = new StubApi({ 'GET /stocks': { items: [stock] }, 'GET /lists': { items: [] }, 'GET /settings': DEFAULT_SETTINGS, 'GET /chains': { chains: [] }, 'GET /portfolios': { items: [] }, [`GET /stocks/${stock.id}`]: { ...stock, ceoStyle: 'operator' } })
    const add = renderApp('/stocks/new', api)
    const addDialog = await screen.findByRole('dialog', { name: 'Add stock' })
    expect(within(addDialog).queryByLabelText(/CEO/i)).not.toBeInTheDocument()
    expect(within(addDialog).queryByText(/CEO/i)).not.toBeInTheDocument()
    add.unmount()
    renderApp(`/stocks/${stock.id}/edit`, api)
    const editDialog = await screen.findByRole('dialog', { name: /Edit/ })
    expect(within(editDialog).queryByLabelText(/CEO/i)).not.toBeInTheDocument()
    expect(within(editDialog).queryByText(/CEO/i)).not.toBeInTheDocument()
  })

  it('TC-C-2490 Delete stock keeps its sentence with no CEO count, and lands on /stocks without a CEO request', async () => {
    const server = ceoServer()
    server.api.on(`DELETE /stocks/${stock.id}`, undefined)
    const { router } = renderApp(`/stocks/${stock.id}`, server.api)
    await screen.findByText('Current: Turnaround · 3 years')
    await userEvent.click(await screen.findByRole('button', { name: 'More actions' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/This can't be undone\./)).toBeInTheDocument()
    expect(dialog.textContent).not.toMatch(/CEO/i)
    const before = server.api.callsTo(`GET /stocks/${stock.id}/ceo-years`).length
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/stocks'))
    expect(server.api.callsTo(`GET /stocks/${stock.id}/ceo-years`).length).toBe(before)
  })

  it('TC-C-2491 the stock table has no CEO column and the Columns menu is unchanged', async () => {
    const api = new StubApi({ 'GET /stocks': { items: [makeStock({ ticker: 'AAA', ceoStyle: 'operator' })] }, 'GET /lists': { items: [] } })
    renderApp('/stocks', api)
    await screen.findByRole('table')
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent).join(' ')).not.toMatch(/CEO/i)
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitemcheckbox').map((i) => i.textContent)).toEqual(['Name', 'Market', 'Exchange', 'Sector', 'Held', 'Size', 'Style', 'Lists'])
  })
})
