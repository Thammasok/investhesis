import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import type { PastePreview, PreviewEntry } from './types'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const nvda = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation', gicsSector: 'Information Technology', listIds: [] })
const STAMP = '2026-12-04T00:00:00.000Z'
const empty = { parties: {}, relations: [], watchPoints: [] }

const entry = (index: number, extra: Partial<PreviewEntry> = {}): PreviewEntry => ({
  index,
  section: 'suppliers',
  kind: 'supplies',
  end: 'from',
  name: `Supplier ${index}`,
  tickerText: `S${index}`,
  role: null,
  criticality: null,
  segment: null,
  note: null,
  relationText: null,
  outcome: 'new',
  ...extra,
})
const preview = (entries: PreviewEntry[], extra: Partial<PastePreview> = {}): PastePreview => ({
  entries,
  suppliers: [],
  watchPoints: [],
  focalMismatch: false,
  ignored: [],
  problems: [],
  ...extra,
})
const base = (extra: Record<string, unknown> = {}) => ({
  'GET /lists': { items: [] },
  'GET /stocks': { items: [nvda] },
  'GET /outside-companies': { companies: [] },
  [`GET /stocks/${nvda.id}`]: nvda,
  [`GET /stocks/${nvda.id}/theses`]: { items: [] },
  [`GET /stocks/${nvda.id}/relations`]: empty,
  ...extra,
})
const PREVIEW = `POST /stocks/${nvda.id}/relations/paste/preview`
const SAVE = `POST /stocks/${nvda.id}/relations/paste`

async function openPaste(text = '{"suppliers":[]}') {
  await userEvent.click(await screen.findByRole('button', { name: 'Paste JSON' }))
  const dialog = await screen.findByRole('dialog', { name: 'Paste relations' })
  const box = within(dialog).getByLabelText('JSON')
  await userEvent.click(box)
  await userEvent.paste(text)
  return { dialog, box }
}

describe('paste dialog', () => {
  it('TC-U-1550 invalid JSON keeps the text and shows the position', async () => {
    const api = new StubApi(
      base({
        [PREVIEW]: () => {
          throw new ApiError(400, { code: 'paste_invalid_json', line: 12, column: 5 })
        },
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    const { dialog, box } = await openPaste('{ not json')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Preview' }))
    expect(await within(dialog).findByText('This is not valid JSON: line 12, column 5. Check for a missing comma.')).toBeInTheDocument()
    expect(box).toHaveValue('{ not json')
    expect(box).toHaveFocus()
    expect(api.callsTo(SAVE)).toHaveLength(0)
  })

  it('TC-U-1551 the save button counts what will be written', async () => {
    const entries = [
      ...Array.from({ length: 10 }, (_, i) => entry(i)),
      entry(10, { name: 'Recorded', outcome: 'exists' }),
      entry(11, { name: 'Broken', outcome: 'error', errors: [{ path: 'name', message: 'is required' }] }),
      entry(12, {
        name: 'PTT',
        outcome: 'ambiguous',
        candidates: [
          { type: 'stock', id: 'th-ptt', market: 'TH', ticker: 'PTT', name: 'PTT TH' },
          { type: 'stock', id: 'us-ptt', market: 'US', ticker: 'PTT', name: 'PTT US' },
        ],
      }),
    ]
    const api = new StubApi(base({ [PREVIEW]: preview(entries, { watchPoints: ['a', 'b', 'c', 'd'] }) }))
    renderApp(`/stocks/${nvda.id}`, api)
    const { dialog } = await openPaste()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Preview' }))
    const save = () => within(dialog).getByRole('button', { name: /^Save \d+ relations?/ })
    expect(await within(dialog).findByRole('heading', { name: 'Check 13 entries' })).toBeInTheDocument()
    expect(save()).toHaveTextContent('Save 10 relations + 4 watch points')
    expect(within(dialog).getByRole('checkbox', { name: 'Include Recorded' })).toBeDisabled()
    expect(within(dialog).getByRole('checkbox', { name: 'Include Broken' })).toBeDisabled()
    expect(within(dialog).getByRole('checkbox', { name: 'Include PTT' })).not.toBeChecked()
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Include Supplier 0' }))
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Include Supplier 1' }))
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Match for PTT' }))
    await userEvent.click(await screen.findByRole('option', { name: /US · PTT/ }))
    expect(save()).toHaveTextContent('Save 9 relations + 4 watch points')
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Add all 4 watch points' }))
    expect(save()).toHaveTextContent(/^Save 9 relations$/)
    expect(api.callsTo(SAVE)).toHaveLength(0)
  })

  it('TC-U-1552 a tier-2 entry with no supplier ticked is not counted', async () => {
    const entries = [
      entry(0, { name: 'TSMC', outcome: 'company', match: { type: 'company', id: 'c-TSMC', name: 'TSMC', tickerText: null } }),
      entry(1, { name: 'ASML', section: 'tier2', outcome: 'new', relationText: 'sells to TSMC', tier2Guess: ['c-TSMC'] }),
    ]
    const api = new StubApi(base({ [PREVIEW]: preview(entries, { suppliers: [{ key: 'c-TSMC', name: 'TSMC', tickerText: null }] }) }))
    renderApp(`/stocks/${nvda.id}`, api)
    const { dialog } = await openPaste()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Preview' }))
    const save = () => within(dialog).getByRole('button', { name: /^Save \d+ relations?/ })
    await waitFor(() => expect(save()).toHaveTextContent('Save 2 relations'))
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'TSMC' }))
    expect(within(dialog).getByText('Pick at least one supplier or untick')).toBeInTheDocument()
    expect(save()).toHaveTextContent('Save 1 relation')
  })

  it('TC-U-1553 save sends the choices by index and closes with the four counts', async () => {
    const entries = [entry(0), entry(1), entry(2), entry(3, { name: 'Forced', tickerText: 'F1' })]
    const api = new StubApi(base({ [PREVIEW]: preview(entries, { watchPoints: ['w'] }), [SAVE]: { added: 4, companiesCreated: 3, watchPointsAdded: 1, skipped: 0 } }))
    renderApp(`/stocks/${nvda.id}`, api)
    const { dialog } = await openPaste('{"suppliers":[1]}')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Preview' }))
    await userEvent.click(await within(dialog).findByRole('combobox', { name: 'Match for Forced' }))
    await userEvent.click(await screen.findByRole('option', { name: 'New outside company' }))
    await userEvent.click(within(dialog).getByRole('button', { name: /^Save 4 relations/ }))
    await waitFor(() => expect(api.callsTo(SAVE)).toHaveLength(1))
    const body = api.callsTo(SAVE)[0]?.body as { text: string; choices: { index: number; match?: unknown }[]; includeWatchPoints: boolean }
    expect(body.text).toBe('{"suppliers":[1]}')
    expect(body.includeWatchPoints).toBe(true)
    expect(body.choices.map((c) => c.index)).toEqual([0, 1, 2, 3])
    expect(body.choices[3]?.match).toEqual({ newCompany: { name: 'Forced', tickerText: 'F1' } })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('4 relations added · 3 outside companies created · 1 watch points added · 0 skipped'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Check/ })).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Relations' })).toHaveFocus())
  })
})

describe('watch points', () => {
  it('TC-U-1554 a move is announced and keeps focus on the moved point', async () => {
    let order = ['A', 'B', 'C']
    const point = (text: string) => ({ id: `w-${text}`, text, order: order.indexOf(text), createdAt: STAMP, updatedAt: STAMP })
    const api = new StubApi(
      base({
        [`GET /stocks/${nvda.id}/relations`]: () => ({ ...empty, watchPoints: order.map(point) }),
        'POST /watch-points/:id/move': () => {
          order = ['B', 'A', 'C']
          return { watchPoint: point('A') }
        },
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for watch point 1' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move down' }))
    await waitFor(() => expect(api.callsTo('POST /watch-points/w-A/move')).toHaveLength(1))
    expect(api.callsTo('POST /watch-points/w-A/move')[0]?.body).toEqual({ direction: 'down' })
    await waitFor(() => expect(screen.getAllByRole('listitem').map((li) => li.textContent).filter((t) => /^[ABC]$/.test(t ?? ''))).toEqual(['B', 'A', 'C']))
    expect(await screen.findByText('Moved to position 2 of 3')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions for watch point 2' })).toHaveFocus())
  })
})
