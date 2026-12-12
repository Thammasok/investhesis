import { configure, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mediaAt } from '@/test/media'
import { renderApp } from '@/test/render-app'
import { makeNote, noteServer, stock, summaryOf } from './cases-helpers'

vi.mock('./editor/load-editor', async () => {
  const { FakeEditor } = await import('./cases-helpers')
  return { loadNoteEditor: () => Promise.resolve({ default: FakeEditor }) }
})
configure({ asyncUtilTimeout: 15_000 })
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.stubGlobal('matchMedia', mediaAt(1280)))

const many = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    makeNote({ id: `t${String(i).padStart(5, '0')}`, title: `Timing note ${i}`, text: `body ${i} `.repeat(20), createdAt: '2026-10-01T10:00:00.000Z', updatedAt: `2026-10-01T10:${String(Math.floor(i / 60) % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}.000Z` }),
  )

describe('Notes timing in jsdom (NFR-001; the real-browser figures are TC-E-2874 and 2875)', () => {
  it('TC-C-2894: the list of 5,000 notes paints within 5 s, a pick re-renders within 10 s (jsdom, generous), and the DOM size is logged', async () => {
    const all = many(5_000)
    const server = noteServer(all)
    server.api.on('GET /notes', () => ({ items: all.map(summaryOf), total: all.length }))
    const t0 = performance.now()
    renderApp('/notes', server.api)
    const nav = await screen.findByRole('navigation', { name: 'Notes' })
    const paint = performance.now() - t0
    const links = within(nav).getAllByRole('link').length
    const user = userEvent.setup()
    const t1 = performance.now()
    await user.click(within(nav).getAllByRole('link')[0]!)
    await waitFor(() => expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument())
    const pick = performance.now() - t1
    const line = `TC-C-2894 list paint ${Math.round(paint)} ms, pick ${Math.round(pick)} ms, links mounted ${links}, elements ${document.getElementsByTagName('*').length}\n`
    process.stderr.write(line)
    expect(paint).toBeLessThan(5_000)
    expect(pick).toBeLessThan(10_000)
  }, 60_000)

  // F-NT-4 (G-3): /notes renders one link per note, so 5,000 notes mount 5,000 links and about 35,000 elements; a pick in
  // jsdom took 3 s. No paging or virtualisation is specified. TC-E-2874 measures the real browser.
  it.fails('TC-C-2894 [F-NT-4]: the list does not mount a link for every one of 5,000 notes', async () => {
    const all = many(5_000)
    const server = noteServer(all)
    server.api.on('GET /notes', () => ({ items: all.map(summaryOf), total: all.length }))
    renderApp('/notes', server.api)
    const nav = await screen.findByRole('navigation', { name: 'Notes' })
    expect(within(nav).getAllByRole('link').length).toBeLessThan(5_000)
  }, 60_000)

  it('TC-C-2894: the stock page with 500 notes paints within 5 s', async () => {
    const all = many(500).map((n) => ({ ...n, stockId: stock.id }))
    const server = noteServer(all)
    const t0 = performance.now()
    renderApp(`/stocks/${stock.id}`, server.api)
    await screen.findByRole('button', { name: /Timing note 499/, hidden: true })
    const ms = performance.now() - t0
    process.stderr.write(`TC-C-2894 stock page 500 notes ${Math.round(ms)} ms\n`)
    expect(ms).toBeLessThan(5_000)
  }, 60_000)
})
