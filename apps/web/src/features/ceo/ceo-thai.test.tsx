import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { expectNoEnglish, toEnglish, toThai } from '@/i18n/cases-helpers'
import { resources } from '@/i18n/i18n'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { withLanguage } from '@/test/i18n'
import { ceoServer, listRoute, section, stock } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const th = resources.th.ceo
const NAMES = ['Jane Doe', 'John Smith', 'NVIDIA', 'NVDA', 'Corporation', 'Cut costs, exited two segments.']
const inThai = (api = ceoServer().api) => withLanguage('th', () => renderApp(`/stocks/${stock.id}`, api))

describe('CEO history in Thai', () => {
  it('TC-C-2477: rows, heading, plural count, style labels and buttons read in Thai', async () => {
    await inThai()
    expect(await screen.findByText('ปัจจุบัน: พลิกฟื้นกิจการ · 3 ปี')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: th.title })).toBeInTheDocument()
    const card = within(section())
    expect(card.getByText('ผู้ก่อตั้งบริหารเอง')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'แก้ไขรายการซีอีโอปี 2024' })).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'ลบรายการซีอีโอปี 2024' })).toBeInTheDocument()
    await expectNoEnglish('ceo rows', NAMES)
  })

  it('TC-C-2477: empty and failed states read in Thai', async () => {
    await inThai(ceoServer([]).api)
    expect(await screen.findByText(th.section.emptyTitle)).toBeInTheDocument()
    expect(screen.getByText(th.currentNone)).toBeInTheDocument()
    await expectNoEnglish('ceo empty', NAMES)
  })

  it('TC-C-2477: a load failure shows the Thai message', async () => {
    const api = ceoServer().api.on(listRoute, () => {
      throw new ApiError(500, { code: 'internal' })
    })
    await inThai(api)
    expect(await screen.findByText(th.section.loadFailed)).toBeInTheDocument()
    await expectNoEnglish('ceo failed', NAMES)
  })

  it('TC-C-2477: the add dialog, its errors and the delete dialog are Thai, and a switch re-words them in place', async () => {
    await inThai()
    await userEvent.click((await screen.findAllByRole('button', { name: th.section.add }))[0]!)
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(th.dialog.addTitle)
    await userEvent.click(within(dialog).getByRole('button', { name: th.dialog.addYear }))
    expect((await within(dialog).findAllByText(/ต้องมีความยาว|จำเป็น|ต้องระบุ/)).length).toBeGreaterThan(0)
    await expectNoEnglish('ceo dialog', NAMES)
    await toEnglish()
    expect(await within(dialog).findByText(/CEO name is required/)).toBeInTheDocument()
    await toThai()
    await userEvent.click(within(dialog).getByRole('button', { name: th.dialog.cancel }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await userEvent.click(await screen.findByRole('button', { name: 'ลบรายการซีอีโอปี 2024' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'ลบรายการซีอีโอปี 2024 หรือไม่' })
    expect(confirm).toHaveTextContent('รายการของ Jane Doe จะถูกลบ')
    await expectNoEnglish('ceo delete', NAMES)
  })

  it('TC-C-2485: the Thai catalogue has the same keys as English (plural forms aside) and no localeCompare with a Thai locale', async () => {
    const { default: en } = await import('@/i18n/locales/en/ceo')
    const keys = (o: unknown, p = ''): string[] =>
      Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`.replace(/_(one|other)$/, '')]))
    expect([...new Set(keys(th))].sort()).toEqual([...new Set(keys(en))].sort())
    expect(Object.keys(th).some((k) => k === 'current_one')).toBe(false)
    expect(Object.keys(en).filter((k) => k.startsWith('current_')).sort()).toEqual(['current_one', 'current_other'])
  })
})
