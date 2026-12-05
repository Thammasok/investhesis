import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { englishLeaks } from '@/i18n/cases-helpers'
import { i18n } from '@/i18n/i18n'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import { STAMP, base, company, dataset, nvda, read } from './cases-helpers'
import type { PastePreview, PreviewEntry } from './types'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// Names, tickers and text typed by the investor stay as typed in any language (FR-316).
const TYPED = ['TSMC', 'MU', 'Fabrinet', 'Wistron', 'Samsung Electronics', 'ASML', 'Microsoft', 'Super Micro', 'Tesla', 'Advanced Micro Devices', 'TSM', 'sources', 'MSFT', 'SMCI', 'TSLA', 'AMD', 'NVDA', 'NVIDIA', 'Corporation', 'Wafers', 'CoWoS', 'Sells', 'EUV', 'machines', 'OEM', 'JSON', 'Supplier', 'PTT', 'Sovereign', 'one', 'two']
const route = `GET /stocks/${nvda.id}/relations`
const entry = (index: number, extra: Partial<PreviewEntry> = {}): PreviewEntry => ({
  index, section: 'suppliers', kind: 'supplies', end: 'from', name: `Supplier ${index}`, tickerText: `S${index}`, role: null, criticality: null, segment: null, note: null, relationText: null, outcome: 'new', ...extra,
})
const previewData: PastePreview = {
  entries: [
    entry(0, { outcome: 'company', match: { type: 'company', id: 'c1', name: 'TSMC', tickerText: null } }),
    entry(1, { section: 'tier2', relationText: 'sells to TSMC', tier2Guess: ['c1'] }),
    entry(2, { section: 'customers', end: 'to', outcome: 'ambiguous', candidates: [{ type: 'stock', id: 'a', market: 'TH', ticker: 'PTT', name: 'PTT' }] }),
    entry(3, { section: 'competitors', kind: 'competes', end: 'to', outcome: 'exists' }),
    entry(4, { outcome: 'error', errors: [{ path: 'name', message: 'is required' }] }),
  ],
  suppliers: [{ key: 'c1', name: 'TSMC', tickerText: null }],
  watchPoints: ['one', 'two'],
  focalMismatch: true,
  ignored: ['sources'],
  problems: [],
}

describe('Thai', () => {
  it('TC-C-1533 every new screen reads in Thai with no English outside names, tickers and typed text', async () => {
    await i18n.changeLanguage('th')
    const d = dataset()
    const parties = d.parties.map((p) => (p.name === 'TSMC' && p.type === 'company' ? { ...p, tickerText: 'TSM / 2330.TW' } : p))
    const msft = makeStock({ ticker: 'MSFT', name: 'Microsoft', listIds: [] })
    const api = new StubApi(
      base({
        'GET /stocks': { items: [nvda, msft] },
        'GET /outside-companies': { companies: [{ ...company('TSMC', 'TSM / 2330.TW'), relationCount: 3 }] },
        [route]: { ...read(parties, d.relations), watchPoints: [{ id: 'w1', text: 'one', order: 0, createdAt: STAMP, updatedAt: STAMP }] },
        [`POST /stocks/${nvda.id}/relations/paste/preview`]: previewData,
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    await screen.findByRole('heading', { level: 3, name: /^ซัพพลายเออร์\s*·/ })
    const card = document.querySelector('[data-relations-section]') as HTMLElement
    const leaks = (root: HTMLElement) => englishLeaks(root, TYPED).map((l) => `${l.where}: ${l.text}`)
    expect(leaks(card)).toEqual([])
    const closeDialog = async (dialog: HTMLElement) => {
      await userEvent.click(within(dialog).getAllByRole('button').find((b) => /ยกเลิก|ย้อนกลับ/.test(b.textContent ?? '')) as HTMLElement)
    }

    // add dialog and its combobox
    await userEvent.click(within(card).getByRole('button', { name: 'เพิ่มความสัมพันธ์' }))
    let dialog = await screen.findByRole('dialog', { name: 'เพิ่มความสัมพันธ์' })
    expect(leaks(dialog)).toEqual([])
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'บริษัท' }))
    expect(leaks(await screen.findByRole('listbox'))).toEqual([])
    await userEvent.keyboard('{Escape}')
    await closeDialog(dialog)

    // edit company and link dialogs
    await userEvent.click(await screen.findByRole('button', { name: /การดำเนินการสำหรับ TSMC/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'แก้ไขบริษัท' }))
    dialog = await screen.findByRole('dialog', { name: 'แก้ไขบริษัท' })
    expect(await within(dialog).findByText(/ใช้ใน 3 ความสัมพันธ์/)).toBeInTheDocument()
    expect(leaks(dialog)).toEqual([])
    await closeDialog(dialog)
    await userEvent.click(await screen.findByRole('button', { name: /การดำเนินการสำหรับ TSMC/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'เชื่อมกับหุ้นที่บันทึกไว้…' }))
    const alert = await screen.findByRole('alertdialog')
    expect(leaks(alert)).toEqual([])
    await userEvent.click(within(alert).getByRole('button', { name: 'ยกเลิก' }))

    // watch point dialog
    await userEvent.click(await screen.findByRole('button', { name: 'เพิ่มรายการ' }))
    dialog = await screen.findByRole('dialog', { name: 'เพิ่มสิ่งที่ต้องจับตา' })
    expect(leaks(dialog)).toEqual([])
    await closeDialog(dialog)

    // paste: step 1 (the sample shows the JSON keys, which stay English by design), step 2 with every outcome
    await userEvent.click(await screen.findByRole('button', { name: 'วาง JSON' }))
    dialog = await screen.findByRole('dialog', { name: 'วางความสัมพันธ์' })
    expect(leaks(dialog)).toEqual([])
    await userEvent.click(within(dialog).getByLabelText('JSON'))
    await userEvent.paste('{}')
    await userEvent.click(within(dialog).getByRole('button', { name: 'ดูตัวอย่าง' }))
    await within(dialog).findByRole('heading', { name: 'ตรวจสอบ 5 รายการ' })
    expect(leaks(dialog)).toEqual([])
    expect(within(dialog).getByRole('button', { name: /^บันทึก \d+ ความสัมพันธ์/ })).toBeInTheDocument()
  })
})
