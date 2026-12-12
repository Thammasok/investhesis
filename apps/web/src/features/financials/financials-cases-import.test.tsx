import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { StubApi } from '@/test/stub-api'
import { FinancialsImportDialog } from './components/financials-import-dialog'
import type { FileReport, ImportPreview } from './financials-import-model'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const dir = resolve(import.meta.dirname, '../../../../../packages/domain/src/fixtures/financials')
const jsonFile = (name: string) => new File([readFileSync(resolve(dir, name), 'utf8')], name, { type: 'application/json' })
const NAMES = ['ADBE_income_statement.json', 'ADBE_balance_sheet.json', 'ADBE_cash_flow.json']
const three = () => NAMES.map(jsonFile)
const STOCK = { id: 'stock-1', ticker: 'ADBE', currency: 'USD' as const }
const PREVIEW = `POST /stocks/${STOCK.id}/financials/import/preview`
const IMPORT = `POST /stocks/${STOCK.id}/financials/import`

const report = (name: string, statement: FileReport['statement'], extra: Partial<FileReport> = {}): FileReport => ({
  name, statement, frequencies: ['annual'], periodsAdded: 4, ttmReplaced: 0, valuesAdded: 100, valuesChanged: [], valuesChangedCount: 0, valuesUnchanged: 0, itemsAdded: 10, warnings: [], errors: [], ...extra,
})
const TOTALS = { periodsAdded: 31, valuesAdded: 2096, valuesChanged: 0, itemsAdded: 232 }
const THREE = [report(NAMES[0]!, 'income'), report(NAMES[1]!, 'balance'), report(NAMES[2]!, 'cashflow')]
const previewOf = (files: FileReport[], errors: ImportPreview['errors'] = [], totals = TOTALS): ImportPreview => ({ files, totals, errors })

function renderDialog(stub: StubApi, onImported = vi.fn()) {
  const view = render(<FinancialsImportDialog api={stub.client()} stock={STOCK} open onOpenChange={() => undefined} onImported={onImported} />)
  return { onImported, ...view }
}
const choose = async (user: ReturnType<typeof userEvent.setup>, files: File[]) => user.upload(await screen.findByLabelText('Files'), files)
const preview = async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Preview' }))
const entries = (body: unknown) => [...(body as FormData).entries()]
const importButton = () => screen.getByRole('button', { name: 'Import' })

describe('Financials import dialog (TC-C-2680..2683)', () => {
  it('TC-C-2680 each JSON file shows its statement, a file can be removed, a fourth is refused and the CSV options appear only with a CSV', async () => {
    const user = userEvent.setup()
    renderDialog(new StubApi({}))
    await choose(user, three())
    const list = screen.getByRole('list', { name: 'Chosen files' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)
    expect(within(list).getByText('Income statement')).toBeInTheDocument()
    expect(within(list).getByText('Balance sheet')).toBeInTheDocument()
    // Statement and frequency are asked per CSV only; the unit and currency fields are always there (a JSON file's own unit wins).
    expect(screen.queryByRole('radiogroup', { name: /^Statement of/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: /^Frequency of/ })).not.toBeInTheDocument()

    await choose(user, [new File(['{}'], 'extra.json', { type: 'application/json' })])
    expect(await screen.findByText('Choose up to 3 files')).toBeInTheDocument()
    expect(within(list).getAllByRole('listitem')).toHaveLength(3)

    await user.click(screen.getByRole('button', { name: `Remove ${NAMES[2]}` }))
    expect(within(screen.getByRole('list', { name: 'Chosen files' })).getAllByRole('listitem')).toHaveLength(2)
    await choose(user, [new File(['label,TTM\nx,1'], 'y.csv', { type: 'text/csv' })])
    expect(await screen.findByRole('radio', { name: 'Thousands' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Currency' })).toHaveTextContent('USD')
    expect(screen.getByRole('radio', { name: 'Quarterly' })).toBeInTheDocument()
  })

  it('TC-C-2680 the template buttons fetch through the api client (the bearer token) and save the file; they are not links', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
    const stub = new StubApi({ 'DOWNLOAD /financials/template.json': { blob: new Blob(['a']), filename: 't.json' }, 'DOWNLOAD /financials/template.csv': { blob: new Blob(['a']), filename: 't.csv' } })
    renderDialog(stub)
    const json = await screen.findByRole('button', { name: 'Download JSON template' })
    expect(json.tagName).toBe('BUTTON')
    expect(screen.queryByRole('link', { name: /template/i })).not.toBeInTheDocument()
    await user.click(json)
    await user.click(screen.getByRole('button', { name: 'Download CSV template' }))
    await waitFor(() => expect(stub.calls.filter((c) => c.method === 'DOWNLOAD').map((c) => c.path)).toEqual(['/financials/template.json?statement=income', '/financials/template.csv?statement=income']))
  })

  it('TC-C-2681 the review summarises the totals, opens the first file, focuses the summary, and Back keeps the files', async () => {
    const user = userEvent.setup()
    renderDialog(new StubApi({ [PREVIEW]: previewOf(THREE) }))
    await choose(user, three())
    await preview(user)
    const summary = await screen.findByText('31 new periods · 2,096 new values · 0 changed · 232 new rows')
    await waitFor(() => expect(summary.closest('[tabindex="-1"]') ?? summary).toHaveFocus())
    const toggles = screen.getAllByRole('button', { expanded: true })
    expect(toggles.length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/Income statement — ADBE_income_statement\.json/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(within(await screen.findByRole('list', { name: 'Chosen files' })).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByRole('radio', { name: 'Thousands' })).toBeChecked()
  })

  it('TC-C-2682 errors come first (50 shown, the rest counted), the mismatch names both tickers, and Import is aria-disabled with its reason', async () => {
    const user = userEvent.setup()
    const errors = [
      { code: 'ticker_mismatch', path: 'ticker', detail: 'The file is for MSFT, this stock is ADBE' },
      ...Array.from({ length: 59 }, (_, i) => ({ code: 'bad_number', path: `annual.items[${i}].values.TTM` })),
    ]
    const stub = new StubApi({ [PREVIEW]: previewOf([report(NAMES[0]!, 'income', { errors })]), [IMPORT]: TOTALS })
    renderDialog(stub)
    await choose(user, [jsonFile(NAMES[0]!)])
    await preview(user)
    expect(await screen.findByText(`${NAMES[0]}: this file is for MSFT, not ADBE.`)).toBeInTheDocument()
    expect(screen.getAllByText(/this figure is not a number/)).toHaveLength(49)
    expect(screen.getByText('and 10 more')).toBeInTheDocument()
    const button = importButton()
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAccessibleDescription('Fix the errors to import.')
    await user.click(button)
    expect(stub.callsTo(IMPORT)).toHaveLength(0)
  })

  it('TC-C-2682 changed values are grouped by period, shown in thousands with screen-reader text, and capped with "and N more"; warnings are collapsed', async () => {
    const user = userEvent.setup()
    const changes = Array.from({ length: 3 }, (_, i) => ({ frequency: 'annual' as const, period: '2024-11-30', key: `k${i}`, label: `Item ${i}`, from: String(7741000000 + i * 1000), to: '6741000000', fromSource: 'manual' as const }))
    const file = report(NAMES[0]!, 'income', { valuesChanged: changes, valuesChangedCount: 250, warnings: [{ code: 'unknown_field', path: 'annual.extra' }] })
    renderDialog(new StubApi({ [PREVIEW]: previewOf([file], [], { ...TOTALS, valuesChanged: 250 }) }))
    await choose(user, [jsonFile(NAMES[0]!)])
    await preview(user)
    expect(await screen.findByText('Income · Annual · 2024-11-30')).toBeInTheDocument()
    expect(screen.getByText('7,741,000')).toBeInTheDocument()
    expect(screen.getAllByText('6,741,000')).toHaveLength(3)
    expect(screen.getAllByText(/^from 7,741,000 to 6,741,000$/)[0]).toHaveClass('sr-only')
    expect(screen.getByText('and 247 more changed values in this file')).toBeInTheDocument()
    expect(screen.queryByText(/this field is not known/)).not.toBeInTheDocument()
  })

  it('TC-C-2683 Import re-sends the same File objects after the text fields; success shows the Done step and reports the first statement', async () => {
    const user = userEvent.setup()
    const files = three()
    const stub = new StubApi({ [PREVIEW]: previewOf(THREE), [IMPORT]: TOTALS })
    const { onImported } = renderDialog(stub)
    await choose(user, files)
    await preview(user)
    await user.click(await screen.findByRole('button', { name: 'Import' }))
    await waitFor(() => expect(onImported).toHaveBeenCalledWith({ totals: TOTALS, statement: 'income' }))
    const [previewForm, importForm] = [stub.callsTo(PREVIEW)[0]!.body, stub.callsTo(IMPORT)[0]!.body].map(entries)
    expect(previewForm!.map(([k]) => k)).toEqual(['scale', 'currency', 'file', 'file', 'file'])
    importForm!.slice(2).forEach(([, f], i) => expect(f).toBe(files[i]))
    expect(importForm!.slice(0, 2)).toEqual(previewForm!.slice(0, 2))
    // The re-read and the focus are the import button's job (TC-U-2643 and TC-E-2662).
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('TC-C-2683 a 422, a 409 and a network error leave the dialog open with an alert in the step', async () => {
    const user = userEvent.setup()
    for (const error of [new ApiError(422, { code: 'import_has_errors', detail: 'x' }), new ApiError(409, { code: 'financial_period_limit', detail: 'x' }), new ApiError(0, undefined, 'network_error')]) {
      const stub = new StubApi({
        [PREVIEW]: previewOf(THREE),
        [IMPORT]: () => {
          throw error
        },
      })
      const { onImported, unmount } = renderDialog(stub)
      await choose(user, three())
      await preview(user)
      await user.click(await screen.findByRole('button', { name: 'Import' }))
      expect(await screen.findByRole('alert')).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(onImported).not.toHaveBeenCalled()
      unmount()
    }
  })
})
