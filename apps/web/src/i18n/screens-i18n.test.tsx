import { MARKETS, MESSAGES } from '@investhesis/domain'
import { act, configure, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { stockOf, serverApi } from '@/features/chains/cases-helpers'
import { buildErrorCsv } from '@/features/imports/error-csv'
import type { PreviewResponse } from '@/features/imports/types'
import { i18n, resources } from '@/i18n/i18n'
import { ApiError } from '@/lib/api-client'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock, makeThesis } from '@/test/stock-fixtures'
import { DEFAULT_SETTINGS, StubApi } from '@/test/stub-api'

const saveFile = vi.hoisted(() => vi.fn())
vi.mock('@/lib/save-file', () => ({ saveFile }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const th = resources.th

// Each test renders the whole app and loads its lazy chunks, which is slow on a busy machine.
configure({ asyncUtilTimeout: 8000 })
vi.setConfig({ testTimeout: 20000 })

beforeEach(() => {
  saveFile.mockClear()
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})

const listsApi = (stocks = [makeStock({ ticker: 'AAA' })]) =>
  new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: [makeList('core', 'Dividend', 1)] }, 'GET /settings': DEFAULT_SETTINGS })

const bytesOf = (blob: Blob) =>
  new Promise<number[]>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve([...new Uint8Array(reader.result as ArrayBuffer)])
    reader.readAsArrayBuffer(blob)
  })

describe('lists, imports, exports, filters, concentration, chains and theses in Thai', () => {
  it('TC-U-1050: the Filters sheet shows Thai names, and the address keeps the canonical value', async () => {
    const stocks = [makeStock({ ticker: 'XOM', gicsSector: 'Energy' }), makeStock({ ticker: 'NEE', gicsSector: 'Utilities' })]
    const api = new StubApi({ 'GET /stocks': { items: stocks }, 'GET /lists': { items: [] } })
    const view = await withLanguage('th', () => renderApp('/stocks', api))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: new RegExp(`^${th.filters.sheet.filters}`) }))
    await user.click(await screen.findByRole('button', { name: new RegExp(th.lenses.names.gicsSector.replace(/[()]/g, '\\$&')) }))
    const box = await screen.findByRole('checkbox', { name: 'พลังงาน, 1 หุ้น' })
    await user.click(box)
    await waitFor(() => expect(view.router.state.location.search).toBe('?gicsSector=Energy'))
    expect(screen.getByRole('checkbox', { name: 'สาธารณูปโภค, 1 หุ้น' })).toBeInTheDocument()
    // The button follows the address a render later, so wait for it.
    expect(await screen.findByRole('button', { hidden: true, name: new RegExp(`^${th.filters.sheet.filters} 1 ${th.filters.sheet.active}`) })).toBeInTheDocument()
  })

  it('TC-U-1051: the CSV export is byte-identical in English and Thai', async () => {
    const stocks = [
      makeStock({ ticker: 'AAA', gicsSector: 'Energy', style: 'Growth' }),
      makeStock({ ticker: 'BBB', gicsSector: 'Utilities', moat: 'Brand' }),
      makeStock({ ticker: 'CCC', market: 'TH', exchange: 'SET', currency: 'THB', setIndustryGroup: 'Resources', gicsSector: 'Energy' }),
    ]
    const saved: number[][] = []
    for (const lng of ['en', 'th'] as const) {
      const view = await withLanguage(lng, () => renderApp('/stocks', listsApi(stocks)))
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: lng === 'en' ? 'Export' : th.exports.menu.export }))
      await user.click(await screen.findByRole('menuitem', { name: new RegExp(lng === 'en' ? 'Download CSV' : th.exports.menu.downloadCsv) }))
      await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(lng === 'en' ? 1 : 2))
      saved.push(await bytesOf(saveFile.mock.calls.at(-1)?.[0] as Blob))
      view.unmount()
    }
    expect(saved[0]?.length).toBeGreaterThan(10)
    expect(saved[1]).toEqual(saved[0])
  })

  it('TC-U-1052: import row errors are Thai on screen and English in the error file', async () => {
    const message = MESSAGES.oneOf(MARKETS)
    const errors = [{ path: 'market', message }]
    const preview: PreviewResponse = {
      fileName: 'f.csv',
      format: 'csv',
      counts: { new: 1, duplicate: 0, error: 1 },
      headerWarnings: ['Unknown column "foo" ignored'],
      ignoredColumns: ['lists'],
      rows: [
        { rowNumber: 2, ticker: 'NVDA', market: 'US', name: 'NVIDIA', status: 'new', errors: [] },
        { rowNumber: 3, ticker: 'XYZ', market: 'JP', name: 'XYZ', status: 'error', errors },
      ],
    }
    const api = new StubApi({ 'GET /lists': { items: [] }, 'POST /imports/preview': preview })
    await withLanguage('th', () => renderApp('/import-export/import', api))
    await userEvent.upload(await screen.findByLabelText(th.imports.drop.chooseFile), new File(['a'], 'f.csv', { type: 'text/csv' }))
    expect((await screen.findAllByText(`market: ต้องเป็นหนึ่งใน: ${MARKETS.join(', ')}`)).length).toBeGreaterThan(0)
    expect(screen.queryByText(new RegExp(MESSAGES.oneOf(MARKETS)))).not.toBeInTheDocument()
    expect(screen.getByText('ข้ามคอลัมน์ที่ไม่รู้จัก "foo"')).toBeInTheDocument()
    expect(screen.getByText('ใหม่ 1')).toBeInTheDocument()
    expect(screen.getByText('ผิดพลาด 1')).toBeInTheDocument()
    expect(buildErrorCsv([{ rowNumber: 3, cells: { market: 'JP' }, errors }])).toContain(`market: ${message}`)
  })

  it('TC-U-1053: file_too_many_rows is Thai and names the 1,000 limit', async () => {
    const api = new StubApi({ 'GET /lists': { items: [] } })
    api.on('POST /imports/preview', () => {
      throw new ApiError(422, { code: 'file_too_many_rows', detail: 'Too many rows' })
    })
    await withLanguage('th', () => renderApp('/import-export/import', api))
    await userEvent.upload(await screen.findByLabelText(th.imports.drop.chooseFile), new File(['a'], 'f.csv', { type: 'text/csv' }))
    expect(await screen.findByText('ไฟล์มีมากกว่า 1,000 แถว ขีดจำกัดคือ 1,000 แถว')).toBeInTheDocument()
    expect(screen.queryByText(/Too many rows/)).not.toBeInTheDocument()
  })

  it('TC-U-1054: concentration keeps its group order and numbers across a switch', async () => {
    const stocks = [
      ...['E1', 'E2', 'E3'].map((t) => makeStock({ ticker: t, gicsSector: 'Energy' })),
      ...['U1', 'U2', 'U3'].map((t) => makeStock({ ticker: t, gicsSector: 'Utilities' })),
    ]
    renderApp('/concentration?lens=gicsSector', listsApi(stocks))
    await screen.findByRole('table')
    const groups = () => screen.getAllByRole('button', { name: /^(Show stocks in|แสดงหุ้นใน)/ }).map((b) => b.getAttribute('aria-label'))
    const before = groups()
    expect(before).toEqual(['Show stocks in Energy', 'Show stocks in Utilities'])
    expect(screen.getAllByText('Over 40%')).toHaveLength(2)
    await act(async () => {
      await i18n.changeLanguage('th')
    })
    expect(groups()).toEqual(['แสดงหุ้นใน พลังงาน', 'แสดงหุ้นใน สาธารณูปโภค'])
    expect(screen.getAllByText('เกิน 40%')).toHaveLength(2)
    expect(screen.getAllByText(/^50(\.0)?%$/).length).toBeGreaterThan(0)
    expect(screen.getByRole('combobox', { name: th.concentration.controls.groupBy })).toHaveTextContent('ภาคธุรกิจ (GICS)')
  })

  it('TC-U-1055: chain lanes and the merge question are Thai, chain names unchanged', async () => {
    const stocks = [
      stockOf('A1', { valueChain: 'AI & Semis', valueChainPosition: 'Upstream' }),
      stockOf('A2', { valueChain: 'AI & Semis', valueChainPosition: 'Downstream' }),
      stockOf('O1', { valueChain: 'Oil & Gas', valueChainPosition: 'Midstream' }),
    ]
    const api = serverApi(stocks)
    await withLanguage('th', () => renderApp('/chains', api))
    const card = (await screen.findByRole('region', { name: 'AI & Semis' })) as HTMLElement
    for (const lane of ['ต้นน้ำ', 'กลางน้ำ', 'ปลายน้ำ']) expect(within(card).getByRole('region', { name: lane })).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(within(card).getByRole('button', { name: th.chains.menu.actionsFor.replace('{{name}}', 'AI & Semis') }))
    await user.click(await screen.findByRole('menuitem', { name: th.chains.menu.edit }))
    const dialog = await screen.findByRole('dialog')
    const input = within(dialog).getByRole('textbox', { name: th.chains.dialog.name })
    await user.clear(input)
    await user.type(input, 'Oil & Gas')
    await user.click(within(dialog).getByRole('button', { name: th.chains.dialog.save }))
    expect(await within(dialog).findByText('รวมเข้ากับ "Oil & Gas" หรือไม่')).toBeInTheDocument()
    expect(within(dialog).getByText(/"AI & Semis" \(2 หุ้น\) และ "Oil & Gas" \(1 หุ้น\) จะรวมเป็นห่วงโซ่เดียวชื่อ "Oil & Gas"/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'รวม 3 หุ้น' })).toBeInTheDocument()
  })

  it('TC-U-1056: thesis entries show Thai types and dates, the target and the note as typed', async () => {
    const stock = makeStock({ ticker: 'NVDA' })
    const entries = [
      makeThesis({ id: 'a', stockId: stock.id, type: 'buy', date: '2026-11-20', note: 'ถือระยะยาว <b>x</b>', targetPrice: '180.0000' }),
      makeThesis({ id: 'b', stockId: stock.id, type: 'review', date: '2026-10-05', note: 'Second' }),
    ]
    const api = new StubApi({
      'GET /lists': { items: [] },
      'GET /stocks': { items: [stock] },
      [`GET /stocks/${stock.id}`]: stock,
      [`GET /stocks/${stock.id}/theses`]: { items: entries },
    })
    await withLanguage('th', () => renderApp(`/stocks/${stock.id}`, api))
    await screen.findAllByRole('article')
    const heading = screen.getByRole('heading', { level: 2, name: th.theses.title })
    const card = within(heading.closest('[data-slot="card"]') as HTMLElement)
    expect(card.getByText('ซื้อ')).toBeInTheDocument()
    expect(card.getByText('ทบทวน')).toBeInTheDocument()
    expect(card.getByText('20 พ.ย. 2026')).toBeInTheDocument()
    expect(card.getByText('5 ต.ค. 2026')).toBeInTheDocument()
    expect(card.getByText('$180.00')).toBeInTheDocument()
    expect(card.getByText('ถือระยะยาว <b>x</b>')).toBeInTheDocument()
    expect(card.getByText('2 บันทึก')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'แก้ไข บันทึกซื้อวันที่ 20 พ.ย. 2026' })).toBeInTheDocument()
    expect(card.queryByText('Edit')).not.toBeInTheDocument()
  })

  it('TC-U-1058: the lists page, its dialogs and toasts are Thai, list names as typed', async () => {
    const api = listsApi([makeStock({ ticker: 'AAA', listIds: ['core'] })])
    api.on('GET /lists/core', makeList('core', 'Dividend', 1))
    api.on('DELETE /lists/core/stocks/s-AAA', undefined)
    await withLanguage('th', () => renderApp('/lists/core', api))
    expect(await screen.findByRole('heading', { level: 1, name: 'Dividend' })).toBeInTheDocument()
    expect(screen.getAllByText('1 หุ้น').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: th.lists.detail.rename })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ลบ AAA ออกจาก Dividend' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ลบ AAA ออกจาก Dividend' }))
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const [text, options] = vi.mocked(toast).mock.calls.at(-1) as unknown as [string, { action: { label: string } }]
    expect(text).toBe('ลบ AAA ออกจาก Dividend แล้ว')
    expect(options.action.label).toBe('เลิกทำ')
  })

  it('TC-U-1059: filter address notes are Thai and follow a switch', async () => {
    renderApp('/stocks?market=JP', listsApi())
    expect(await screen.findByText(/isn't a Market value/)).toBeInTheDocument()
    await act(async () => {
      await i18n.changeLanguage('th')
    })
    expect(screen.getByText('"JP" ไม่ใช่ค่าของ ตลาด จึงไม่ใช้ตัวกรองนี้')).toBeInTheDocument()
  })
})
