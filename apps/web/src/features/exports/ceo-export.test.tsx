import { EXPORT_COLUMNS } from '@investhesis/domain'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withLanguage } from '@/test/i18n'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

const saveFile = vi.hoisted(() => vi.fn())
vi.mock('@/lib/save-file', () => ({ saveFile }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// CEO Style T-007, TC-C-2482: the CSV and the copied table carry ceo_style as the canonical key, in both languages.
const stocks = () => [
  makeStock({ ticker: 'AAA', ceoStyle: 'turnaround' }),
  makeStock({ ticker: 'BBB', ceoStyle: 'financial_engineer' }),
  makeStock({ ticker: 'CCC', ceoStyle: 'turnaround' }),
  makeStock({ ticker: 'DDD', ceoStyle: null }),
]
const apiFor = () => new StubApi({ 'GET /stocks': { items: stocks() }, 'GET /lists': { items: [makeList('core', 'Core', 0)] } })
const textOf = (blob: Blob) => new Promise<string>((resolve) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.readAsText(blob)
})
const lines = (text: string) => text.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean)
const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

beforeEach(() => saveFile.mockClear())
afterEach(() => {
  if (original) Object.defineProperty(navigator, 'clipboard', original)
  else Reflect.deleteProperty(navigator, 'clipboard')
})

async function exportBoth(path: string, csvName: RegExp, copyName: RegExp, menu: string) {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  renderApp(path, apiFor())
  await screen.findByRole('searchbox')
  await userEvent.click(screen.getByRole('button', { name: menu }))
  await userEvent.click(screen.getByRole('menuitem', { name: csvName }))
  await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1))
  const [blob, name] = saveFile.mock.calls[0] as [Blob, string]
  await userEvent.click(screen.getByRole('button', { name: menu }))
  await userEvent.click(await screen.findByRole('menuitem', { name: copyName }))
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
  return { csv: lines(await textOf(blob)), name, copied: writeText.mock.calls[0]?.[0] as string }
}

describe('export carries the CEO style', () => {
  it('TC-C-2482 English: ceo_style in the header, canonical keys, rows as filtered on screen, tabs and no BOM for the clipboard', async () => {
    const { csv, name, copied } = await exportBoth('/stocks?ceoStyle=turnaround&ceoStyle=', /Download CSV/, /Copy as table/, 'Export')
    const column = csv[0]!.split(',').indexOf('ceo_style')
    expect(csv[0]).toBe(EXPORT_COLUMNS.join(','))
    expect(column).toBeGreaterThan(-1)
    expect(csv.slice(1).map((l) => [l.split(',')[0], l.split(',')[column]])).toEqual([['AAA', 'turnaround'], ['CCC', 'turnaround'], ['DDD', '']])
    expect(name).toMatch(/^investhesis-stocks-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(copied.startsWith('﻿')).toBe(false)
    const rows = lines(copied)
    expect(rows[0]).toBe(EXPORT_COLUMNS.join('\t'))
    expect(rows.slice(1).map((l) => l.split('\t')[column])).toEqual(['turnaround', 'turnaround', ''])
  })

  it('TC-C-2482 Thai: the same keys and the same file name; only the menu is Thai', async () => {
    const english = await exportBoth('/stocks?ceoStyle=financial_engineer', /Download CSV/, /Copy as table/, 'Export')
    saveFile.mockClear()
    document.body.innerHTML = ''
    await withLanguage('th', async () => {
      const thai = await exportBoth('/stocks?ceoStyle=financial_engineer', /CSV/, /ตาราง|คัดลอก/, 'ส่งออก')
      expect(thai.csv).toEqual(english.csv)
      expect(thai.name).toBe(english.name)
      expect(thai.copied).toBe(english.copied)
    })
  })
})
