import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { makeCeoYear } from '@/test/stock-fixtures'
import { StubApi, deferred } from '@/test/stub-api'
import { ceoB, ceoServer, listRoute, section, stock } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const open = (api: StubApi) => renderApp(`/stocks/${stock.id}`, api)
const withRows = (rows: unknown) => ceoServer().api.on(listRoute, rows)

describe('CEO section', () => {
  it('TC-U-2440: the heading names the current style and the count; rows come newest first', async () => {
    open(ceoServer(ceoB().filter((r) => r.year !== 2023)).api)

    expect(await screen.findByText('Current: Turnaround · 2 years')).toBeInTheDocument()
    const rows = within(section()).getAllByRole('article')
    expect(rows.map((r) => r.querySelector('time')?.textContent)).toEqual(['2024', '2021'])
    expect(within(rows[0]!).getByText('Jane Doe')).toBeInTheDocument()
    expect(within(rows[0]!).getByText('Turnaround').closest('[data-slot="badge"]')).not.toBeNull()
    expect(within(rows[0]!).getByRole('button', { name: 'Edit 2024 CEO entry' })).toBeInTheDocument()
    expect(within(rows[0]!).getByRole('button', { name: 'Delete 2024 CEO entry' })).toBeInTheDocument()
  })

  it('TC-C-2460: the card sits on its own tab, after Relations and Thesis, with the rows in an ol of articles', async () => {
    open(ceoServer().api)
    await screen.findByText('Current: Turnaround · 3 years')
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    const at = (name: string) => headings.findIndex((h) => h === name)
    expect(at('CEO history')).toBeGreaterThan(at('Relations'))
    expect(at('CEO history')).toBeGreaterThan(at('Thesis'))
    const list = within(section()).getByRole('list', { name: 'CEO history' })
    expect(within(list).getAllByRole('article')).toHaveLength(3)
    expect(within(section()).getAllByText(/^\d{4}$/).map((t) => t.getAttribute('datetime'))).toEqual(['2024', '2023', '2021'])
  })

  it('TC-C-2461: no rows is the empty card with one Add year; one row says "1 year"', async () => {
    open(withRows({ items: [] }))
    expect(await screen.findByText('No CEO history yet')).toBeInTheDocument()
    expect(screen.getByText('Current: not set')).toBeInTheDocument()
    expect(within(section()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Add year'])
  })

  it('TC-C-2461: a single row reads "1 year" and shows Add year in the header', async () => {
    open(withRows({ items: [makeCeoYear({ id: 'a', stockId: stock.id, year: 2020, style: 'operator' })] }))
    expect(await screen.findByText('Current: Operator · 1 year')).toBeInTheDocument()
    expect(within(section()).getByRole('button', { name: 'Add year' })).toBeInTheDocument()
  })

  it('TC-C-2462: the page does not wait for the rows; the card shows a busy skeleton, and a re-read keeps the last rows', async () => {
    const pending = deferred<unknown>()
    const api = ceoServer().api.on(listRoute, () => pending.promise)
    const { router } = open(api)
    expect(await screen.findByRole('heading', { name: 'Classification' })).toBeInTheDocument()
    expect(within(section()).getByText('Loading CEO history')).toBeInTheDocument()
    expect(section().querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(within(section()).queryByRole('button')).not.toBeInTheDocument()
    pending.resolve({ items: ceoB() })
    expect(await screen.findByText('Current: Turnaround · 3 years')).toBeInTheDocument()

    const second = deferred<unknown>()
    api.on(listRoute, () => second.promise)
    void router.revalidate()
    await waitFor(() => expect(api.callsTo(listRoute).length).toBeGreaterThan(1))
    expect(screen.getAllByRole('article')).toHaveLength(3)
    expect(section().querySelector('[aria-busy="true"]')).toBeNull()
    second.resolve({ items: [] })
    expect(await screen.findByText('No CEO history yet')).toBeInTheDocument()
  })

  it('TC-C-2463: gaps in years are not filled, and a long note is clamped with Show more', async () => {
    const long = Array.from({ length: 5 }, (_, i) => `line ${i}`).join('\n')
    open(
      withRows({
        items: [
          makeCeoYear({ id: 'c3', stockId: stock.id, year: 2024, note: long }),
          makeCeoYear({ id: 'c2', stockId: stock.id, year: 2003, note: 'one\ntwo' }),
          makeCeoYear({ id: 'c1', stockId: stock.id, year: 1985 }),
        ],
      }),
    )
    expect(await screen.findAllByRole('article')).toHaveLength(3)
    const more = within(section()).getAllByRole('button', { name: 'Show more' })
    expect(more).toHaveLength(1)
    expect(more[0]).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(more[0]!)
    expect(within(section()).getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('TC-C-2464: markup in a name or note is shown as text and nothing is injected', async () => {
    open(
      withRows({
        items: [
          makeCeoYear({
            id: 'x',
            stockId: stock.id,
            ceoName: '<img src=x onerror=alert(1)>',
            note: '<script>alert(1)</script> **bold** [l](javascript:x)',
          }),
        ],
      }),
    )
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
    expect(screen.getByText(/<script>alert\(1\)<\/script> \*\*bold\*\*/)).toBeInTheDocument()
    expect(section().querySelector('img, script, a[href^="javascript:"]')).toBeNull()
  })
})

describe('CEO section: load failure', () => {
  it('TC-U-2445 and TC-C-2476: a failed read is a local alert with Retry and no Add year; the page stays; Retry re-reads', async () => {
    let calls = 0
    const api = ceoServer().api.on(listRoute, () => {
      if (++calls === 1) throw new ApiError(500, { code: 'internal' })
      return { items: ceoB() }
    })
    open(api)

    const alert = await screen.findByRole('alert', {}, { timeout: 4000 })
    expect(alert).toHaveTextContent("Couldn't load the CEO history.")
    expect(screen.getByRole('heading', { name: 'Classification' })).toBeInTheDocument()
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument()
    expect(within(section()).queryByRole('button', { name: 'Add year' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Thesis' })).toBeInTheDocument()

    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Current: Turnaround · 3 years', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(api.callsTo(listRoute)).toHaveLength(2)
  })
})
