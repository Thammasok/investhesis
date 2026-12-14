import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { StubApi } from '@/test/stub-api'
import { STAMP, base, nvda } from './cases-helpers'
import type { PastePreview, PreviewEntry } from './types'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})

const route = `GET /stocks/${nvda.id}/relations`
const PREVIEW = `POST /stocks/${nvda.id}/relations/paste/preview`
const SAVE = `POST /stocks/${nvda.id}/relations/paste`
const point = (text: string, order: number) => ({ id: `w-${order}`, text, order, createdAt: STAMP, updatedAt: STAMP })
const withPoints = (texts: string[]) => ({ parties: {}, relations: [], watchPoints: texts.map(point) })
const entry = (index: number, extra: Partial<PreviewEntry> = {}): PreviewEntry => ({
  index, section: 'suppliers', kind: 'supplies', end: 'from', name: `Supplier ${index}`, tickerText: `S${index}`, role: null, criticality: null, segment: null, note: null, relationText: null, outcome: 'new', ...extra,
})
const preview = (entries: PreviewEntry[], extra: Partial<PastePreview> = {}): PastePreview => ({ entries, suppliers: [], watchPoints: [], focalMismatch: false, ignored: [], problems: [], ...extra })
const open = (api: StubApi) => renderApp(`/stocks/${nvda.id}`, api)
const stubs = (extra: Record<string, unknown>) => new StubApi(base({ 'GET /outside-companies': { companies: [] }, [route]: withPoints([]), ...extra }))

async function toStep2(api: StubApi, text = '{"suppliers":[]}') {
  open(api)
  await userEvent.click(await screen.findByRole('button', { name: 'Paste JSON' }))
  const dialog = await screen.findByRole('dialog', { name: 'Paste relations' })
  await userEvent.click(within(dialog).getByLabelText('JSON'))
  await userEvent.paste(text)
  await userEvent.click(within(dialog).getByRole('button', { name: 'Preview' }))
  await within(dialog).findByRole('heading', { name: /^Check \d+ entries$/ })
  return dialog
}

describe('watch points', () => {
  it('TC-C-1524 the watch-point dialog counts to 300 and refuses blank text', async () => {
    const api = stubs({ [`POST /stocks/${nvda.id}/watch-points`]: { watchPoint: point('a', 0) } })
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Add point' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add watch point' })
    const box = within(dialog).getByLabelText('What to watch')
    await userEvent.click(box)
    await userEvent.paste('x'.repeat(310))
    expect(within(dialog).getByText('300 / 300')).toBeInTheDocument()
    await userEvent.clear(box)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(await within(dialog).findByText('Write what to watch.')).toBeInTheDocument()
    expect(api.callsTo(`POST /stocks/${nvda.id}/watch-points`)).toHaveLength(0)
    await userEvent.type(box, '  a  ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(api.callsTo(`POST /stocks/${nvda.id}/watch-points`)).toHaveLength(1))
    expect(api.callsTo(`POST /stocks/${nvda.id}/watch-points`)[0]?.body).toEqual({ text: 'a' })
  })

  it('TC-C-1525 Move up and down are disabled at the ends and Add point is aria-disabled at 20', async () => {
    open(stubs({ [route]: withPoints(['A', 'B', 'C']) }))
    const items = async (n: number) => {
      await userEvent.click(await screen.findByRole('button', { name: `Actions for watch point ${n}` }))
      const up = await screen.findByRole('menuitem', { name: 'Move up' })
      const down = screen.getByRole('menuitem', { name: 'Move down' })
      const state = [up.getAttribute('aria-disabled'), down.getAttribute('aria-disabled')]
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
      return state
    }
    expect(await items(1)).toEqual(['true', null])
    expect(await items(3)).toEqual([null, 'true'])
  })

  it('TC-C-1525 (b) at 20 points Add point is aria-disabled with its tooltip and opens nothing', async () => {
    open(stubs({ [route]: withPoints(Array.from({ length: 20 }, (_, i) => `W${i}`)) }))
    const add = await screen.findByRole('button', { name: 'Add point' })
    expect(add).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(add)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // The click left focus on the button already; the tooltip opens on a fresh focus.
    act(() => add.blur())
    act(() => add.focus())
    expect((await screen.findAllByText('20 watch points is the most allowed.')).length).toBeGreaterThan(0)
  })

  it('TC-C-1526 deleting a watch point offers Undo that puts it back at its place', async () => {
    const deleted = point('B', 1)
    const api = stubs({ [route]: withPoints(['A', 'B', 'C']), 'DELETE /watch-points/:id': { watchPoint: deleted, index: 1 }, [`POST /stocks/${nvda.id}/watch-points/restore`]: { watchPoint: deleted } })
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for watch point 2' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Watch point removed', expect.anything()))
    const [, options] = vi.mocked(toast).mock.calls.at(-1) as [string, { duration: number; action: { label: string; onClick: () => void } }]
    expect([options.duration, options.action.label]).toEqual([5000, 'Undo'])
    options.action.onClick()
    await waitFor(() => expect(api.callsTo(`POST /stocks/${nvda.id}/watch-points/restore`)).toHaveLength(1))
    expect(api.callsTo(`POST /stocks/${nvda.id}/watch-points/restore`)[0]?.body).toEqual({ watchPoint: deleted, index: 1 })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Watch point restored'))
  })
})

describe('the paste dialog', () => {
  it('TC-C-1527 step 1 counts bytes, shows the format help and keeps the text and focus after an error', async () => {
    let n = 0
    const api = stubs({ [PREVIEW]: () => { n += 1; throw new ApiError(n === 1 ? 413 : 400, { code: n === 1 ? 'paste_too_large' : 'paste_too_many_entries' }) } })
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Paste JSON' }))
    const dialog = await screen.findByRole('dialog', { name: 'Paste relations' })
    const box = within(dialog).getByLabelText('JSON')
    await userEvent.click(box)
    await userEvent.paste('x'.repeat(4300))
    expect(within(dialog).getByText('4.2 / 100 KB')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Show the format' }))
    expect(await within(dialog).findByText(/criticality is very_high/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Preview' }))
    expect(await within(dialog).findByText('The text is larger than 100 KB.')).toBeInTheDocument()
    expect(box).toHaveValue('x'.repeat(4300))
    await waitFor(() => expect(box).toHaveFocus())
    await userEvent.click(within(dialog).getByRole('button', { name: 'Preview' }))
    expect(await within(dialog).findByText('Too many entries. The most in one paste is 200.')).toBeInTheDocument()
  })

  it('TC-C-1528 step 2 groups entries in section order with icon-and-text outcomes and a summary', async () => {
    const entries = [
      entry(0, { name: 'Sup', outcome: 'company', match: { type: 'company', id: 'c1', name: 'Sup', tickerText: null } }),
      entry(1, { name: 'Tier', section: 'tier2', outcome: 'new' }),
      entry(2, { name: 'Cust', section: 'customers', end: 'to' }),
      entry(3, { name: 'Chan', section: 'channel', end: 'to', segment: 'oem_channel' }),
      entry(4, { name: 'Rival', section: 'competitors', kind: 'competes', end: 'to', outcome: 'exists' }),
      entry(5, { name: 'Broken', outcome: 'error', errors: [{ path: 'name', message: 'is required' }] }),
    ]
    const dialog = await toStep2(stubs({ [PREVIEW]: preview(entries, { watchPoints: ['one'] }) }))
    expect(within(dialog).getAllByRole('heading', { level: 3 }).map((h) => h.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Suppliers · 2', 'Tier-2 suppliers · 1', 'Customers · 1', 'Channel partners · 1', 'Competitors · 1', 'Watch points · 1'])
    expect(within(dialog).getByText(/1 match saved stocks or companies · 3 new outside companies · 1 already recorded · 1 with an error/)).toBeInTheDocument()
    const row = within(dialog).getByRole('group', { name: /^SupS0$/ })
    expect(within(row).getByText('Matches outside company')).toBeInTheDocument()
    expect(within(dialog).getByRole('group', { name: /Rival/ })).toHaveTextContent('Already recorded (skipped)')
    expect(within(dialog).getByRole('group', { name: /Broken/ })).toHaveTextContent('Error: is required')
    expect(within(dialog).getByRole('checkbox', { name: 'Include Sup' })).toBeChecked()
  })

  it('TC-C-1529 recorded and error rows are disabled and an ambiguous row needs a pick', async () => {
    const entries = [
      entry(0, { name: 'Recorded', outcome: 'exists' }),
      entry(1, { name: 'Broken', outcome: 'error', errors: [{ path: 'name', message: 'is required' }] }),
      entry(2, { name: 'PTT', outcome: 'ambiguous', candidates: [{ type: 'stock', id: 'th', market: 'TH', ticker: 'PTT', name: 'PTT TH' }, { type: 'stock', id: 'us', market: 'US', ticker: 'PTT', name: 'PTT US' }] }),
    ]
    const dialog = await toStep2(stubs({ [PREVIEW]: preview(entries) }))
    for (const name of ['Recorded', 'Broken']) {
      const box = within(dialog).getByRole('checkbox', { name: `Include ${name}` })
      expect(box).toBeDisabled()
      expect(box).not.toBeChecked()
    }
    const ptt = within(dialog).getByRole('checkbox', { name: 'Include PTT' })
    expect([ptt.getAttribute('aria-checked'), ptt.hasAttribute('disabled') || ptt.getAttribute('data-disabled') !== null]).toEqual(['false', true])
    expect(within(dialog).getByRole('combobox', { name: 'Match for PTT' })).toHaveAttribute('aria-invalid', 'true')
    expect(within(dialog).getByRole('button', { name: /^Save 0 relations/ })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Match for PTT' }))
    await userEvent.click(await screen.findByRole('option', { name: /TH · PTT/ }))
    expect(within(dialog).getByRole('checkbox', { name: 'Include PTT' })).toBeChecked()
    expect(within(dialog).getByRole('button', { name: /^Save 1 relation$/ })).toBeInTheDocument()
  })

  it('TC-C-1530 a tier-2 row lists the ticked suppliers and the stock\'s saved ones, pre-ticked by the guess', async () => {
    const entries = [
      entry(0, { name: 'TSMC', outcome: 'company', match: { type: 'company', id: 'c-tsmc', name: 'TSMC', tickerText: null } }),
      entry(1, { name: 'Samsung' }),
      entry(2, { name: 'ASML', section: 'tier2', relationText: 'sells to TSMC', tier2Guess: ['c-tsmc'] }),
    ]
    const suppliers = [{ key: 'c-tsmc', name: 'TSMC', tickerText: null }, { key: 'c-micron', name: 'Micron', tickerText: 'MU' }, { key: 'entry:1', name: 'Samsung', tickerText: null }]
    const dialog = await toStep2(stubs({ [PREVIEW]: preview(entries, { suppliers }) }))
    const tier = within(dialog).getByRole('group', { name: /ASML/ })
    const boxes = within(tier).getAllByRole('checkbox').map((b) => [b.getAttribute('aria-checked'), b.parentElement?.textContent])
    expect(boxes.filter(([, text]) => /TSMC|Micron|Samsung/.test(text ?? '')).map(([c]) => c)).toEqual(['true', 'false', 'false'])
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Include Samsung' }))
    expect(within(tier).queryByText('Samsung')).not.toBeInTheDocument()
    await userEvent.click(within(tier).getByRole('checkbox', { name: /TSMC/ }))
    expect(within(tier).getByText('Pick at least one supplier or untick')).toBeInTheDocument()
  })

  it('TC-C-1531 Back keeps the text and a failed save keeps the preview and the choices', async () => {
    const api = stubs({ [PREVIEW]: preview([entry(0), entry(1)]), [SAVE]: () => { throw new ApiError(409, { code: 'watch_point_limit' }) } })
    const dialog = await toStep2(api, '{"suppliers":[1,2]}')
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Include Supplier 1' }))
    await userEvent.click(within(dialog).getByRole('button', { name: /^Save 1 relation$/ }))
    expect(await within(dialog).findByText(/Nothing was saved: This stock already has 20 watch points\./)).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: 'Include Supplier 1' })).not.toBeChecked()
    expect(within(dialog).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Back' }))
    expect(within(dialog).getByLabelText('JSON')).toHaveValue('{"suppliers":[1,2]}')
    expect(api.callsTo(SAVE)).toHaveLength(1)
  })

  it('TC-C-1531 Try again sends the save again while the page is still re-reading after the refusal', async () => {
    // Arrange: the re-read that follows the refused save hangs, so the fetcher stays busy after its answer is shown.
    let reads = 0
    const held = new Promise<never>(() => {})
    const api = stubs({
      // The stock page's loader awaits its lists read; the relations read itself is not awaited.
      'GET /lists': () => (++reads === 1 ? { items: [] } : held),
      [PREVIEW]: preview([entry(0)]),
      [SAVE]: () => { throw new ApiError(409, { code: 'watch_point_limit' }) },
    })
    const dialog = await toStep2(api, '{"suppliers":[1]}')
    await userEvent.click(within(dialog).getByRole('button', { name: /^Save 1 relation$/ }))
    await within(dialog).findByText(/Nothing was saved/)

    // Act
    await userEvent.click(within(dialog).getByRole('button', { name: 'Try again' }))

    // Assert
    await waitFor(() => expect(api.callsTo(SAVE)).toHaveLength(2))
  })

  it('TC-C-1532 the focal mismatch and the ignored keys are shown as status notes', async () => {
    const dialog = await toStep2(stubs({ [PREVIEW]: preview([entry(0)], { focalMismatch: true, ignored: ['sources', 'weight'] }) }))
    const notes = within(dialog).getAllByRole('status').map((n) => n.textContent)
    expect(notes.some((n) => /about .*but this page is NVDA/.test(n ?? ''))).toBe(true)
    expect(notes).toContain('Not used: sources, weight.')
  })
})
