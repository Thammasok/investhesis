import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { StubApi, deferred } from '@/test/stub-api'
import { STAMP, base, company, dataset, entryOf, nvda, read, rel, section, self, stockParty } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})

const route = `GET /stocks/${nvda.id}/relations`
const open = (api: StubApi) => renderApp(`/stocks/${nvda.id}`, api)

describe('the Relations section: groups, entries and states', () => {
  it('TC-C-1500 a group of more than 8 shows 8 and Show all N; the choice is kept until the page is left', async () => {
    const suppliers = Array.from({ length: 11 }, (_, i) => company(`Sup ${String(i).padStart(2, '0')}`))
    const { router } = open(new StubApi(base({ [route]: read(suppliers, suppliers.map((s) => rel(s, self, { criticality: 'low' }))) })))
    const show = await screen.findByRole('button', { name: 'Show all 11' })
    expect(show).toHaveAttribute('aria-expanded', 'false')
    expect(within(section()).getAllByRole('listitem')).toHaveLength(8)
    await userEvent.click(show)
    expect(within(section()).getAllByRole('listitem')).toHaveLength(11)
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true')
    await router.navigate('/stocks')
    await router.navigate(`/stocks/${nvda.id}`)
    expect(await screen.findByRole('button', { name: 'Show all 11' })).toBeInTheDocument()
  })

  it('TC-C-1501 a long or multi-line note is clamped to two lines with More and Less', async () => {
    const [a, b, c] = [company('Long'), company('Lines'), company('Short')]
    open(new StubApi(base({ [route]: read([a, b, c], [rel(a, self, { note: 'x'.repeat(300) }), rel(b, self, { note: 'one\ntwo' }), rel(c, self, { note: 'short' })]) })))
    await screen.findByText('Long')
    const long = entryOf('Long')
    expect(within(long).getByText('x'.repeat(300))).toHaveClass('line-clamp-2')
    await userEvent.click(within(long).getByRole('button', { name: 'More' }))
    expect(within(long).getByText('x'.repeat(300))).not.toHaveClass('line-clamp-2')
    await userEvent.click(within(long).getByRole('button', { name: 'Less' }))
    expect(within(long).getByText('x'.repeat(300))).toHaveClass('line-clamp-2')
    expect(within(entryOf('Lines')).getByRole('button', { name: 'More' })).toBeInTheDocument()
    expect(within(entryOf('Short')).queryByRole('button', { name: 'More' })).not.toBeInTheDocument()
    expect(within(entryOf('Lines')).getByText(/one\s*two/)).toHaveClass('whitespace-pre-line')
  })

  it('TC-C-1502 the section heading counts direct relations only and each group shows its own count', async () => {
    const sup = ['S1', 'S2', 'S3', 'S4', 'S5'].map((x) => company(x))
    const cus = ['C1', 'C2', 'C3'].map((x) => stockParty(x))
    const amd = stockParty('AMD')
    const t2 = ['T1', 'T2'].map((x) => company(x))
    const relations = [...sup.map((s) => rel(s, self)), ...cus.map((c) => rel(self, c)), rel(amd, self, { kind: 'competes' }), rel(t2[0] as { id: string }, sup[0] as { id: string }), rel(t2[1] as { id: string }, sup[1] as { id: string })]
    open(new StubApi(base({ [route]: read([...sup, ...cus, amd, ...t2], relations) })))
    await screen.findByRole('heading', { level: 3, name: /Suppliers/ })
    expect(within(section()).getByText('9 relations')).toBeInTheDocument()
    expect(within(section()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Suppliers · 5', 'Tier-2 suppliers · 2', 'Customers · 3', 'Competitors · 1', 'Watch points · 0'])
  })

  it('TC-C-1503 the entry menu offers the actions of its kind', async () => {
    const d = dataset()
    open(new StubApi(base({ [route]: read(d.parties, d.relations) })))
    await screen.findByRole('heading', { level: 3, name: /Suppliers/ })
    const items = async (button: string) => {
      await userEvent.click(screen.getByRole('button', { name: button }))
      const names = (await screen.findAllByRole('menuitem')).map((m) => m.textContent)
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
      return names
    }
    expect(await items('Actions for TSMC as a supplier')).toEqual(['Edit relation', 'Delete relation', 'Edit company', 'Link to saved stock…', 'Add supplier of TSMC'])
    expect(await items('Actions for Microsoft as a customer')).toEqual(['Edit relation', 'Delete relation'])
    expect(await items('Actions for Advanced Micro Devices as a competitor')).toEqual(['Edit relation', 'Delete relation'])
    expect(await items('Actions for ASML as a tier-2 supplier')).toEqual(['Edit link', 'Delete link', 'Edit company', 'Link to saved stock…'])
  })

  it('TC-C-1504 menu buttons are named by party and role, so the list of buttons is unambiguous', async () => {
    const d = dataset()
    open(new StubApi(base({ [route]: read(d.parties, d.relations) })))
    await screen.findByRole('heading', { level: 3, name: /Suppliers/ })
    const names = screen.getAllByRole('button', { name: /^Actions for / }).map((b) => b.getAttribute('aria-label'))
    expect(names).toContain('Actions for TSMC as a supplier')
    expect(names).toContain('Actions for Microsoft as a customer')
    expect(names).toContain('Actions for Advanced Micro Devices as a competitor')
    expect(names).toContain('Actions for ASML as a tier-2 supplier')
    expect(new Set(names.filter((n) => !/watch point/.test(n ?? ''))).size).toBe(names.filter((n) => !/watch point/.test(n ?? '')).length)
  })

  it('TC-C-1505 criticality, kind and the outside mark are words, not colour alone', async () => {
    const [a, b, c, d2] = [company('A'), company('B'), company('C'), company('D')]
    const held = stockParty('HLD', 'Held Co', true)
    const rs = [rel(a, self, { criticality: 'very_high' }), rel(b, self, { criticality: 'high' }), rel(c, self, { criticality: 'medium' }), rel(d2, self, { criticality: 'low' }), rel(held, self)]
    open(new StubApi(base({ [route]: read([a, b, c, d2, held], rs) })))
    await screen.findByRole('heading', { level: 3, name: /Suppliers/ })
    expect(within(entryOf('A')).getByText('Very high')).toBeInTheDocument()
    expect(within(entryOf('B')).getByText('High')).toBeInTheDocument()
    expect(within(entryOf('C')).getByText('Medium')).toBeInTheDocument()
    expect(within(entryOf('D')).getByText('Low')).toBeInTheDocument()
    expect(within(entryOf('A')).getByText('Outside')).toBeInTheDocument()
    expect(within(entryOf('Held Co')).getByText('Held')).toBeInTheDocument()
    expect(within(entryOf('Held Co')).queryByText('Outside')).not.toBeInTheDocument()
  })

  it('TC-C-1506 empty, loading and failed states render in place, beside the other cards', async () => {
    open(new StubApi(base({ [route]: read([], []) })))
    const empty = await screen.findByText('No suppliers, customers or competitors recorded for NVDA yet.')
    expect(empty).toBeInTheDocument()
    expect(within(section()).getByRole('button', { name: 'Add relation' })).toBeInTheDocument()
    expect(within(section()).getByRole('button', { name: 'Paste JSON' })).toBeInTheDocument()
  })

  it('TC-C-1506 (b) loading shows an aria-busy block with a screen-reader label; a failed read shows an alert with Retry', async () => {
    const held = deferred<unknown>()
    const view = open(new StubApi(base({ [route]: () => held.promise })))
    expect(await screen.findByText('Loading relations')).toBeInTheDocument()
    expect(section().querySelector('[aria-busy="true"]')).not.toBeNull()
    held.reject(new ApiError(500, { code: 'internal' }))
    expect(await screen.findByText('Relations could not be loaded.')).toBeInTheDocument()
    expect(within(section()).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('NVDA')
    view.unmount()
  })

  it('TC-C-1507 while a re-read runs the last relations stay on screen', async () => {
    const d = dataset()
    let phase: 'first' | 'held' = 'first'
    const second = deferred<unknown>()
    const api = new StubApi(
      base({
        [route]: () => (phase === 'first' ? read(d.parties, d.relations) : second.promise),
        'PATCH /relations/:id': () => {
          phase = 'held'
          return { relation: { ...d.relations[0], role: 'New role', updatedAt: '2026-12-05T00:00:00.000Z' } }
        },
      }),
    )
    open(api)
    await screen.findByRole('heading', { level: 3, name: /Suppliers/ })
    await userEvent.click(screen.getByRole('button', { name: 'Actions for TSMC as a supplier' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit relation' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit relation' })
    await userEvent.clear(within(dialog).getByLabelText(/What TSMC supplies/))
    await userEvent.type(within(dialog).getByLabelText(/What TSMC supplies/), 'New role')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.callsTo('PATCH /relations/r-0').length + api.callsTo(`PATCH /relations/${d.relations[0]?.id}`).length).toBe(1))
    await waitFor(() => expect(api.callsTo(route).length).toBe(2))
    expect(screen.queryByText('Loading relations')).not.toBeInTheDocument()
    expect(within(section()).getByText('Wafers + CoWoS')).toBeInTheDocument()
    second.resolve(read(d.parties, d.relations))
  })

  it('TC-C-1521 after a delete focus goes to the next entry, else the previous, else the group heading, else the section heading', async () => {
    const a = ['A', 'B', 'C'].map((x) => company(x))
    const solo = company('Solo')
    const x = stockParty('XCU')
    const all = [...a, solo, x]
    let rows = [...a.map((p) => rel(p, self, { criticality: 'high' })), rel(self, x), rel(solo, x, { kind: 'supplies' })]
    rows = rows.slice(0, 5)
    const api = new StubApi(
      base({
        [route]: () => read(all, rows),
        'DELETE /relations/:id': (r: { params?: Record<string, string> }) => {
          const gone = rows.find((q) => q.id === r.params?.id)
          rows = rows.filter((q) => q.id !== r.params?.id)
          return { snapshot: { relations: [gone], companies: [] } }
        },
      }),
    )
    open(api)
    await screen.findByRole('heading', { level: 3, name: /Suppliers/ })
    const del = async (name: string) => {
      await userEvent.click(screen.getByRole('button', { name }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete relation' }))
    }
    await del('Actions for A as a supplier')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions for B as a supplier' })).toHaveFocus())
    await del('Actions for C as a supplier')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions for B as a supplier' })).toHaveFocus())
    await del('Actions for B as a supplier')
    // The group is empty now and no longer drawn, so its heading cannot take focus: the section heading does.
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Relations' })).toHaveFocus())
    await del('Actions for XCU as a customer')
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Relations' })).toHaveFocus())
  })

  it('TC-C-1523 the stock delete confirmation says how many relations go, and nothing while unknown or zero', async () => {
    const run = async (relations: unknown, expected: string | null) => {
      const view = open(new StubApi(base({ [route]: relations })))
      await screen.findByRole('heading', { level: 2, name: 'Relations' })
      await userEvent.click(screen.getByRole('button', { name: 'More actions' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }))
      const dialog = await screen.findByRole('alertdialog')
      if (expected) expect(dialog).toHaveTextContent(expected)
      else expect(dialog.textContent).not.toMatch(/relation/)
      view.unmount()
    }
    const many = Array.from({ length: 21 }, (_, i) => company(`P${i}`))
    await run(read(many, many.map((p) => rel(p, self))), 'This also deletes its 21 relations.')
    await run(read([many[0] as ReturnType<typeof company>], [rel(many[0] as { id: string }, self)]), 'This also deletes its 1 relation.')
    await run(read([], []), null)
    await run(() => {
      throw new ApiError(500, { code: 'internal' })
    }, null)
  })

  it('TC-C-1535 text typed by the investor is shown verbatim as text and never as HTML or markdown', async () => {
    const a = company('<img src=x onerror=alert(1)>')
    open(new StubApi(base({ [route]: read([a], [rel(a, self, { note: '**bold** [x](javascript:alert(1))', role: 'ก <b>role</b>' })]) })))
    await screen.findByText('<img src=x onerror=alert(1)>')
    expect(section().querySelector('img, b, strong, a[href^="javascript"]')).toBeNull()
    expect(within(section()).getByText('**bold** [x](javascript:alert(1))')).toBeInTheDocument()
    expect(within(section()).getByText('ก <b>role</b>')).toBeInTheDocument()
    expect(STAMP).toBeTruthy()
  })
})
