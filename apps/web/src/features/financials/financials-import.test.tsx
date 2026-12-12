import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { useRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { StubApi } from '@/test/stub-api'
import { i18n } from '@/i18n/i18n'
import { FinancialsImportButton } from './components/financials-import-button'
import { FinancialsImportDialog } from './components/financials-import-dialog'
import { KNOWN_ISSUES, type FileReport, type ImportPreview } from './financials-import-model'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const dir = resolve(import.meta.dirname, '../../../../../packages/domain/src/fixtures/financials')
const jsonFile = (name: string) => new File([readFileSync(resolve(dir, name), 'utf8')], name, { type: 'application/json' })
const STOCK = { id: 'stock-1', ticker: 'ADBE', currency: 'USD' as const }
const PREVIEW = `POST /stocks/${STOCK.id}/financials/import/preview`
const IMPORT = `POST /stocks/${STOCK.id}/financials/import`

const report = (name: string, statement: FileReport['statement'], extra: Partial<FileReport> = {}): FileReport => ({
  name,
  statement,
  frequencies: ['annual'],
  periodsAdded: 4,
  ttmReplaced: 0,
  valuesAdded: 100,
  valuesChanged: [],
  valuesChangedCount: 0,
  valuesUnchanged: 0,
  itemsAdded: 10,
  warnings: [],
  errors: [],
  ...extra,
})
const previewOf = (files: FileReport[], errors: ImportPreview['errors'] = []): ImportPreview => ({
  files,
  totals: { periodsAdded: 9, valuesAdded: 890, valuesChanged: 0, itemsAdded: 30 },
  errors,
})
const THREE = [report('ADBE_income_statement.json', 'income'), report('ADBE_balance_sheet.json', 'balance'), report('ADBE_cash_flow.json', 'cashflow')]

function renderDialog(stub: StubApi, onImported = vi.fn()) {
  const view = render(<FinancialsImportDialog api={stub.client()} stock={STOCK} open onOpenChange={() => undefined} onImported={onImported} />)
  return { onImported, ...view }
}
const choose = async (user: ReturnType<typeof userEvent.setup>, files: File[]) => {
  const input = await screen.findByLabelText('Files')
  await user.upload(input, files)
}
const entries = (body: unknown) => [...(body as FormData).entries()]
const importButton = () => screen.getByRole('button', { name: 'Import' })

describe('Financials import dialog', () => {
  it('TC-U-2640: three JSON files send the same fields and the same File objects on Preview and Import', async () => {
    const user = userEvent.setup()
    const stub = new StubApi({ [PREVIEW]: previewOf(THREE), [IMPORT]: previewOf(THREE).totals })
    const { onImported } = renderDialog(stub)
    const files = [jsonFile('ADBE_income_statement.json'), jsonFile('ADBE_balance_sheet.json'), jsonFile('ADBE_cash_flow.json')]
    await choose(user, files)
    await within(screen.getByRole('list', { name: 'Chosen files' })).findByText('Cash flow')
    expect(screen.queryByRole('radiogroup', { name: /^Frequency of/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    await waitFor(() => expect(importButton()).toBeInTheDocument())
    await user.click(importButton())
    await waitFor(() => expect(onImported).toHaveBeenCalled())
    const sent = [...stub.callsTo(PREVIEW), ...stub.callsTo(IMPORT)].map((c) => entries(c.body))
    expect(sent).toHaveLength(2)
    expect(sent[0]!.map(([k]) => k)).toEqual(['scale', 'currency', 'file', 'file', 'file'])
    expect(sent[0]!.slice(0, 2)).toEqual([['scale', '1000'], ['currency', 'USD']])
    expect(sent[0]!.slice(2).map(([, f]) => f)).toEqual(files)
    expect(sent[1]!.map(([k, v]) => [k, v])).toEqual(sent[0]!.map(([k, v]) => [k, v]))
    sent[1]!.slice(2).forEach(([, f], i) => expect(f).toBe(files[i]))
    expect(onImported).toHaveBeenCalledWith({ totals: previewOf(THREE).totals, statement: 'income' })
  })

  it('TC-U-2641: a fourth file is refused and the list keeps three', async () => {
    const user = userEvent.setup()
    renderDialog(new StubApi({}))
    await choose(user, [jsonFile('ADBE_income_statement.json'), jsonFile('ADBE_balance_sheet.json'), jsonFile('ADBE_cash_flow.json')])
    await choose(user, [new File(['{}'], 'extra.json', { type: 'application/json' })])
    expect(await screen.findByText('Choose up to 3 files')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Chosen files' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    expect(within(list).queryByText('extra.json')).not.toBeInTheDocument()
  })

  it('TC-U-2642: an error blocks Import, names the file first, and pressing it sends nothing', async () => {
    const user = userEvent.setup()
    const bad = report('ADBE_cash_flow.json', 'cashflow', { errors: [{ code: 'ticker_mismatch', path: 'ticker', detail: 'The file is for MSFT, this stock is ADBE' }] })
    const stub = new StubApi({ [PREVIEW]: previewOf([THREE[0]!, THREE[1]!, bad]), [IMPORT]: previewOf(THREE).totals })
    renderDialog(stub)
    await choose(user, [jsonFile('ADBE_income_statement.json'), jsonFile('ADBE_balance_sheet.json'), jsonFile('ADBE_cash_flow.json')])
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText('ADBE_cash_flow.json: this file is for MSFT, not ADBE.')).toBeInTheDocument()
    const button = importButton()
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAccessibleDescription('Fix the errors to import.')
    await user.click(button)
    expect(stub.callsTo(IMPORT)).toHaveLength(0)
    // Back keeps the files and options.
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(within(await screen.findByRole('list', { name: 'Chosen files' })).getAllByRole('listitem')).toHaveLength(3)
  })

  it('a CSV shows its own statement and frequency and sends them by index; Thai text follows the language', async () => {
    const user = userEvent.setup()
    const csv = new File(['label,2024-11-30\nTotal Revenue,1'], 'adbe-q.csv', { type: 'text/csv' })
    const stub = new StubApi({ [PREVIEW]: previewOf([report('adbe-q.csv', 'income')]) })
    renderDialog(stub)
    await choose(user, [jsonFile('ADBE_balance_sheet.json'), csv])
    await user.click(await screen.findByRole('radio', { name: 'Quarterly' }))
    await user.click(screen.getByRole('radio', { name: 'Millions' }))
    await user.click(screen.getByRole('combobox', { name: 'Currency' }))
    await user.click(await screen.findByRole('option', { name: 'THB' }))
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    await screen.findByRole('button', { name: 'Import' })
    expect(entries(stub.callsTo(PREVIEW)[0]!.body).map(([k, v]) => [k, v instanceof File ? v.name : v])).toEqual([
      ['scale', '1000000'],
      ['currency', 'THB'],
      ['csv.1.statement', 'income'],
      ['csv.1.frequency', 'quarterly'],
      ['file', 'ADBE_balance_sheet.json'],
      ['file', 'adbe-q.csv'],
    ])
  })

  it('a failed preview shows the problem in the step and changes nothing', async () => {
    const user = userEvent.setup()
    const stub = new StubApi({
      [PREVIEW]: () => {
        throw new ApiError(422, { code: 'file_unreadable', detail: 'bad.json: the file is not valid JSON' })
      },
    })
    renderDialog(stub)
    await choose(user, [new File(['x'], 'bad.json', { type: 'application/json' })])
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText('bad.json: A file could not be read. Use UTF-8 text in JSON or CSV form.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Preview' })).toBeInTheDocument()
  })

  it('shows changed values per period in thousands, capped with "and N more", and collapsed warnings', async () => {
    const user = userEvent.setup()
    const changed = report('ADBE_income_statement.json', 'income', {
      valuesChanged: [{ frequency: 'annual', period: '2024-11-30', key: 'totalOperatingProfitLoss', label: 'Total Operating Profit/Loss', from: '7741000000', to: '6741000000', fromSource: 'manual' }],
      valuesChangedCount: 3,
      warnings: [{ code: 'unknown_field', path: 'annual.extra' }],
    })
    renderDialog(new StubApi({ [PREVIEW]: previewOf([changed]) }))
    await choose(user, [jsonFile('ADBE_income_statement.json')])
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText('Income · Annual · 2024-11-30')).toBeInTheDocument()
    expect(screen.getByText('Total Operating Profit/Loss')).toBeInTheDocument()
    expect(screen.getByText('7,741,000')).toBeInTheDocument()
    expect(screen.getByText('and 2 more changed values in this file')).toBeInTheDocument()
    expect(screen.queryByText(/this field is not known/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'show' }))
    expect(screen.getByText(/this field is not known and was skipped \(at annual\.extra\)/)).toBeInTheDocument()
  })

  it('TC-U-2643: after a successful import the Done step, a re-read, fin=balance and, on Done, focus on the heading', async () => {
    const user = userEvent.setup()
    const stub = new StubApi({
      [PREVIEW]: previewOf([report('ADBE_balance_sheet.json', 'balance'), report('ADBE_income_statement.json', 'income')]),
      [IMPORT]: { periodsAdded: 9, valuesAdded: 890, valuesChanged: 0, itemsAdded: 5 },
    })
    let loads = 0
    function Harness() {
      const heading = useRef<HTMLHeadingElement>(null)
      return (
        <div>
          <h2 ref={heading} tabIndex={-1}>
            Financials
          </h2>
          <FinancialsImportButton api={stub.client()} stock={STOCK} headingRef={heading} />
        </div>
      )
    }
    const router = createMemoryRouter([{ path: '/stocks/:id', loader: () => ++loads, element: <Harness /> }], { initialEntries: ['/stocks/stock-1?tab=financials'] })
    render(<RouterProvider router={router} />)
    await user.click(await screen.findByRole('button', { name: 'Import' }))
    await choose(user, [jsonFile('ADBE_balance_sheet.json'), jsonFile('ADBE_income_statement.json')])
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    const dialog = screen.getByRole('dialog')
    await user.click(await within(dialog).findByRole('button', { name: 'Import' }))
    // The dialog stays open on its Done step (no toast); the re-read and the statement switch happen behind it.
    expect(await within(dialog).findByRole('status')).toHaveTextContent('Imported 9 periods · 890 values')
    expect(toast.success).not.toHaveBeenCalled()
    // The re-read remounts the section (and its dialog), so nothing is re-read until Done.
    expect(loads).toBe(1)
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(router.state.location.search).toBe('?tab=financials&fin=balance'))
    await waitFor(() => expect(loads).toBeGreaterThan(1))
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Financials' })).toHaveFocus())
  })

  it('downloads a template for the chosen statement through the api client', async () => {
    const user = userEvent.setup()
    const create = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }))
    const stub = new StubApi({ 'DOWNLOAD /financials/template.csv': { blob: new Blob(['a']), filename: 't.csv' } })
    renderDialog(stub)
    await user.click(await screen.findByRole('button', { name: 'Download CSV template' }))
    await waitFor(() => expect(stub.calls.filter((c) => c.method === 'DOWNLOAD').map((c) => c.path)).toEqual(['/financials/template.csv?statement=income']))
  })

  it('every issue code and API problem has a message in English and Thai', () => {
    for (const lng of ['en', 'th']) {
      for (const code of [...KNOWN_ISSUES, 'unknown']) expect(i18n.exists(`financials:import.issues.${code}`, { lng, fallbackLng: false }), `${lng} issue ${code}`).toBe(true)
      for (const code of ['file_unreadable', 'file_empty', 'import_has_errors', 'financial_period_limit', 'financial_item_limit', 'file_too_large', 'network_error', 'validation_failed']) {
        expect(i18n.exists(`problems:${code}`, { lng, fallbackLng: false }), `${lng} problem ${code}`).toBe(true)
      }
    }
  })

  it('words an unknown code generically, caps errors at 50 with "and N more"', async () => {
    const user = userEvent.setup()
    const many = report('ADBE_income_statement.json', 'income', { errors: Array.from({ length: 52 }, (_, i) => ({ code: i === 0 ? 'brand_new_code' : 'bad_number', path: `annual.items[${i}]` })) })
    renderDialog(new StubApi({ [PREVIEW]: previewOf([many]) }))
    await choose(user, [jsonFile('ADBE_income_statement.json')])
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    expect(await screen.findByText('ADBE_income_statement.json: this file has a problem (at annual.items[0]).')).toBeInTheDocument()
    expect(screen.getAllByText(/this figure is not a number/)).toHaveLength(49)
    expect(screen.getByText('and 2 more')).toBeInTheDocument()
  })

  it('words the dialog and an error in Thai, with the file name kept as it is', async () => {
    const user = userEvent.setup()
    await i18n.changeLanguage('th')
    const bad = report('ADBE_cash_flow.json', 'cashflow', { errors: [{ code: 'ticker_mismatch', path: 'ticker', detail: 'The file is for MSFT, this stock is ADBE' }] })
    renderDialog(new StubApi({ [PREVIEW]: previewOf([bad]) }))
    expect(await screen.findByRole('heading', { name: 'นำเข้างบการเงิน' })).toBeInTheDocument()
    await user.upload(screen.getByLabelText('ไฟล์'), [jsonFile('ADBE_cash_flow.json')])
    await user.click(screen.getByRole('button', { name: 'ดูตัวอย่าง' }))
    expect(await screen.findByText('ADBE_cash_flow.json: ไฟล์นี้เป็นของ MSFT ไม่ใช่ ADBE')).toBeInTheDocument()
  })
  it('TC-U-2644: the dialog follows the stock import: three steps, a drop zone that takes dropped files, and a Done step that starts over', async () => {
    const user = userEvent.setup()
    const stub = new StubApi({ [PREVIEW]: previewOf([report('ADBE_income_statement.json', 'income')]), [IMPORT]: { periodsAdded: 4, valuesAdded: 100, valuesChanged: 0, itemsAdded: 10 } })
    const { onImported } = renderDialog(stub)
    const steps = await screen.findByRole('list', { name: 'Import steps' })
    expect(within(steps).getByText('File').closest('li')).toHaveAttribute('aria-current', 'step')
    // A drop onto the zone adds the files like the picker does; a drop of text does nothing.
    const zone = screen.getByLabelText('Files').closest('label')!
    fireEvent.drop(zone, { dataTransfer: { files: [] } })
    expect(screen.queryByRole('list', { name: 'Chosen files' })).not.toBeInTheDocument()
    fireEvent.drop(zone, { dataTransfer: { files: [jsonFile('ADBE_income_statement.json')] } })
    expect(await within(screen.getByRole('list', { name: 'Chosen files' })).findByText('ADBE_income_statement.json')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    await within(screen.getByRole('dialog')).findByRole('button', { name: 'Import' })
    expect(within(steps).getByText('Review').closest('li')).toHaveAttribute('aria-current', 'step')
    await user.click(importButton())
    expect(await screen.findByRole('status')).toHaveTextContent('Imported 4 periods · 100 values')
    expect(onImported).toHaveBeenCalledTimes(1)
    expect(within(steps).getByText('Done').closest('li')).toHaveAttribute('aria-current', 'step')
    await user.click(screen.getByRole('button', { name: 'Import another' }))
    expect(within(steps).getByText('File').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(screen.queryByRole('list', { name: 'Chosen files' })).not.toBeInTheDocument()
  })
})
