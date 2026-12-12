import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { englishLeaks, expectNoEnglish, THAI } from '@/i18n/cases-helpers'
import { i18n } from '@/i18n/i18n'
import { withLanguage } from '@/test/i18n'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { makeNote, noteServer, stock, summaryOf } from './cases-helpers'

const load = vi.hoisted(() => vi.fn())
vi.mock('./editor/load-editor', async () => {
  const { FakeEditor } = await import('./cases-helpers')
  load.mockImplementation(() => Promise.resolve({ default: FakeEditor }))
  return { loadNoteEditor: () => load() }
})
configure({ asyncUtilTimeout: 20000 })
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.stubGlobal('matchMedia', mediaAt(1280))
})

const path = `/stocks/${stock.id}`
const base = `${path}/notes`
// NT-H: the notes' own text is Thai; ticker and company names are data and allowed in Latin.
const own = ['ADBE', 'Adobe', 'Inc']
const q3 = makeNote({ id: 'n1', title: 'งบไตรมาสที่ 3', text: 'กำไรสุทธิ เพิ่มขึ้น', pinned: true, createdAt: '2026-12-04T10:00:00.000Z', updatedAt: '2026-12-08T12:00:00.000Z' })
const val = makeNote({ id: 'n2', title: 'มูลค่าที่เหมาะสม', text: 'อัตราผลตอบแทน', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' })
const sectionTh = () => screen.getByRole('heading', { level: 2, name: 'บันทึก', hidden: true }).closest('[data-slot="card"]') as HTMLElement
const waitSection = async () => {
  await screen.findByRole('heading', { level: 2, name: 'บันทึก', hidden: true })
  return sectionTh()
}

function notesApi(initial = [q3, val], extra: Record<string, unknown> = {}) {
  const server = noteServer(initial)
  server.api.on('GET /notes', (r: { path?: string }) => {
    const q = new URLSearchParams(((r as unknown as { path: string }).path.split('?')[1]) ?? '').get('q')
    const items = server.list().filter((n) => (q ? `${n.title} ${n.excerpt}`.includes(q) : true))
    return { items: items.map(summaryOf), total: server.list().length }
  })
  for (const [k, v] of Object.entries(extra)) server.api.on(k, v)
  return server
}

describe('Notes in Thai (cases)', () => {
  it('TC-C-2891: the stock page section is Thai when filled, empty and failed, with Thai dates and plurals', async () => {
    await withLanguage('th', async () => {
      const filled = renderApp(path, notesApi().api)
      await waitSection()
      await waitFor(() => within(sectionTh()).getByRole('button', { name: /งบไตรมาสที่ 3/ }))
      await waitFor(() => expect(sectionTh()).toHaveTextContent('2 บันทึก'))
      expect(sectionTh()).toHaveTextContent(/ธ\.ค\./)
      expect(sectionTh()).toHaveTextContent(/20\d\d/)
      await expectNoEnglish('section filled', own)
      filled.unmount()

      const empty = renderApp(path, notesApi([]).api)
      await waitSection()
      await screen.findByText('ยังไม่มีบันทึก')
      await expectNoEnglish('section empty', own)
      empty.unmount()

      renderApp(path, notesApi([], { [`GET ${base}`]: () => { throw new ApiError(500, { code: 'boom' }) } }).api)
      await waitFor(() => within(sectionTh()).getByRole('alert'))
    expect(within(sectionTh()).getByRole('alert')).toHaveTextContent('โหลดบันทึกไม่ได้')
      await expectNoEnglish('section error', own)
    })
  }, 30_000)

  it('TC-C-2891: the sheet (read, edit, new) and its dialogs are Thai', async () => {
    await withLanguage('th', async () => {
      const user = userEvent.setup()
      renderApp(path, notesApi().api)
      await waitSection()
      await user.click(await screen.findByRole('button', { name: /งบไตรมาสที่ 3/, hidden: true }))
      const dialog = await screen.findByRole('dialog')
      await within(dialog).findByRole('heading', { level: 2, name: 'งบไตรมาสที่ 3' })
      await expectNoEnglish('sheet read', own)
      await user.click(within(dialog).getByRole('button', { name: 'แก้ไข' }))
      const title = await within(dialog).findByRole('textbox', { name: 'ชื่อเรื่อง' })
      await within(dialog).findByRole('textbox', { name: 'บันทึก' })
      await expectNoEnglish('sheet edit', own)
      await user.type(title, '!')
      await user.keyboard('{Escape}')
      const discard = await screen.findByRole('alertdialog')
      expect(discard.textContent).toMatch(THAI)
      expect(englishLeaks(discard)).toEqual([])
      await user.click(within(discard).getByRole('button', { name: 'ทิ้ง' }))
    })
  }, 40_000)

  it('TC-C-2891: the Notes page states are Thai: filled, none chosen, no notes, no results, not found', async () => {
    await withLanguage('th', async () => {
      const filled = renderApp('/notes', notesApi().api)
      await screen.findByRole('navigation', { name: 'บันทึก' })
      await screen.findByText('เลือกบันทึกเพื่ออ่าน')
      expect(screen.getByText('2 บันทึก')).toBeInTheDocument()
      await expectNoEnglish('page filled', own)
      filled.unmount()

      const none = renderApp('/notes?q=zzz', notesApi().api)
      expect(await screen.findByText(/ไม่พบบันทึกที่ตรงกับ/)).toBeInTheDocument()
      await expectNoEnglish('page no results', [...own, 'zzz'])
      none.unmount()

      const missing = renderApp('/notes/x', notesApi().api)
      expect(await screen.findByText('ไม่มีบันทึกนี้หรือถูกลบไปแล้ว')).toBeInTheDocument()
      missing.unmount()

      renderApp('/notes', notesApi([]).api.on('GET /notes', { items: [], total: 0 }))
      expect(await screen.findByText('ยังไม่มีบันทึก')).toBeInTheDocument()
      await expectNoEnglish('page empty', own)
    })
  }, 40_000)

  it('TC-C-2891: a note\'s own text is shown as typed in both languages', async () => {
    const hostile = makeNote({ id: 'n7', title: 'Own title', text: 'Own text', createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' })
    for (const lng of ['en', 'th'] as const) {
      await withLanguage(lng, async () => {
        const { unmount } = renderApp('/notes/n7', notesApi([hostile]).api)
        expect(await screen.findByRole('heading', { level: 2, name: 'Own title' })).toBeInTheDocument()
        expect(screen.getAllByText('Own text').length).toBeGreaterThan(0)
        unmount()
      })
    }
  }, 30_000)

  it('TC-C-2893: switching language in place keeps the typed title and the dirty state, and sends no request', async () => {
    const user = userEvent.setup()
    const server = notesApi()
    renderApp(path, server.api)
    await user.click(await screen.findByRole('button', { name: /งบไตรมาสที่ 3/, hidden: true }))
    const dialog = await screen.findByRole('dialog')
    await user.click(await within(dialog).findByRole('button', { name: 'Edit' }))
    const title = await within(dialog).findByRole('textbox', { name: 'Title' })
    fireEvent.change(title, { target: { value: 'พิมพ์ไว้' } })
    const calls = server.api.calls.length
    await i18n.changeLanguage('th')
    expect(await within(dialog).findByRole('textbox', { name: 'ชื่อเรื่อง' })).toHaveValue('พิมพ์ไว้')
    expect(within(dialog).getByRole('button', { name: 'บันทึก' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('ทิ้งการเปลี่ยนแปลงหรือไม่')
    expect(server.api.calls.length).toBe(calls)
    await i18n.changeLanguage('en')
    await waitFor(() => expect(screen.getByRole('alertdialog')).toHaveTextContent('Discard'))
  }, 40_000)
})
