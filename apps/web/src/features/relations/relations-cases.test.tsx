import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { describe, expect, it, vi } from 'vitest'
import { englishLeaks } from '@/i18n/cases-helpers'
import { i18n } from '@/i18n/i18n'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi, deferred } from '@/test/stub-api'
import type { Criticality, Party, Relation, Segment } from './types'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const nvda = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation', gicsSector: 'Information Technology', listIds: [] })
const STAMP = '2026-12-04T00:00:00.000Z'

let n = 0
const company = (name: string, tickerText: string | null = null): Party => ({ type: 'company', id: `c-${name}`, name, tickerText, note: null })
const stockParty = (ticker: string, name = ticker, held = false): Party => ({ type: 'stock', id: `s-${ticker}`, market: 'US', ticker, name, held })
const rel = (
  from: { id: string },
  to: { id: string },
  extra: { kind?: 'supplies' | 'competes'; criticality?: Criticality; segment?: Segment; role?: string; note?: string } = {},
): Relation => ({
  id: `r-${n++}`,
  kind: extra.kind ?? 'supplies',
  fromId: from.id,
  toId: to.id,
  role: extra.role ?? null,
  criticality: extra.criticality ?? null,
  segment: extra.segment ?? null,
  note: extra.note ?? null,
  createdAt: STAMP,
  updatedAt: STAMP,
})
const self = { id: nvda.id }
const read = (parties: Party[], relations: Relation[]) => ({
  parties: Object.fromEntries(parties.map((p) => [p.id, p])),
  relations,
  watchPoints: [],
})

/** The NVDA dataset of TC-U-1506 plus ASML as a tier-2 supplier through TSMC and Samsung Electronics. */
function dataset() {
  const [tsmc, mu, fab, wis, samsung, asml] = ['TSMC', 'MU', 'Fabrinet', 'Wistron', 'Samsung Electronics', 'ASML'].map((x) => company(x)) as [Party, Party, Party, Party, Party, Party]
  const [msft, smci, tesla, amd] = [stockParty('MSFT', 'Microsoft'), stockParty('SMCI', 'Super Micro'), stockParty('TSLA', 'Tesla'), stockParty('AMD', 'Advanced Micro Devices', true)]
  const parties = [tsmc, mu, fab, wis, samsung, asml, msft, smci, tesla, amd]
  const relations = [
    rel(tsmc, self, { criticality: 'very_high', role: 'Wafers + CoWoS' }),
    rel(mu, self, { criticality: 'high' }),
    rel(fab, self, { criticality: 'medium' }),
    rel(wis, self),
    rel(samsung, self, { criticality: 'high' }),
    rel(self, msft, { segment: 'hyperscaler' }),
    rel(self, smci, { segment: 'oem_channel' }),
    rel(self, tesla),
    rel(amd, self, { kind: 'competes' }),
    rel(asml, tsmc, { note: 'Sells EUV machines' }),
    rel(asml, samsung),
  ]
  return { parties, relations, tsmc, msft }
}

const base = (extra: Record<string, unknown> = {}) => ({
  'GET /lists': { items: [makeList('core', 'Core')] },
  'GET /stocks': { items: [nvda] },
  [`GET /stocks/${nvda.id}`]: nvda,
  [`GET /stocks/${nvda.id}/theses`]: { items: [] },
  ...extra,
})
const section = () => document.querySelector('[data-relations-section]') as HTMLElement
const entryOf = (name: string) => within(section()).getByText(name).closest('li') as HTMLElement

describe('relations section', () => {
  it('TC-U-1542 groups render in order with headings and counts', async () => {
    const d = dataset()
    renderApp(`/stocks/${nvda.id}`, new StubApi(base({ [`GET /stocks/${nvda.id}/relations`]: read(d.parties, d.relations) })))
    await screen.findByRole('heading', { level: 3, name: /Suppliers/ })
    const headings = within(section())
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent?.replace(/\s+/g, ' ').trim())
    expect(headings).toEqual(['Suppliers · 5', 'Tier-2 suppliers · 1', 'Customers · 3', 'Competitors · 1', 'Watch points · 0'])
    expect(within(section()).getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['Hyperscaler', 'OEM / channel', 'Not set'])
    const tsmc = entryOf('TSMC')
    expect(within(tsmc).getByText('Outside')).toBeInTheDocument()
    expect(within(tsmc).getByText('Very high')).toBeInTheDocument()
    expect(within(entryOf('Advanced Micro Devices')).getByText('Held')).toBeInTheDocument()
    expect(within(section()).getByText(/via Samsung Electronics, TSMC/)).toBeInTheDocument()
    expect(within(section()).getByRole('button', { name: 'Actions for Microsoft as a customer' })).toBeInTheDocument()
  })

  it('TC-U-1543 a failed relations read is local, and Retry reads again', async () => {
    const d = dataset()
    let reads = 0
    const api = new StubApi(
      base({
        [`GET /stocks/${nvda.id}/relations`]: () => {
          reads += 1
          if (reads === 1) throw new ApiError(500, { code: 'internal' })
          return read(d.parties, d.relations)
        },
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    expect(await within(await screen.findByRole('heading', { level: 2, name: 'Relations' }).then(() => section())).findByText('Relations could not be loaded.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('NVDA')
    expect(screen.getByRole('heading', { level: 2, name: 'Thesis' })).toBeInTheDocument()
    await userEvent.click(within(section()).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { level: 3, name: /Suppliers/ })).toBeInTheDocument()
    expect(reads).toBe(2)
  })

  it('TC-U-1544 adds a customer from the dialog', async () => {
    const msft = makeStock({ ticker: 'MSFT', name: 'Microsoft', listIds: [] })
    const added = rel(self, { id: msft.id }, { segment: 'hyperscaler' })
    let saved = false
    const api = new StubApi(
      base({
        'GET /stocks': { items: [nvda, msft] },
        'GET /outside-companies': { companies: [] },
        [`GET /stocks/${nvda.id}/relations`]: () => (saved ? read([{ type: 'stock', id: msft.id, market: 'US', ticker: 'MSFT', name: 'Microsoft', held: false }], [added]) : read([], [])),
        'POST /relations': () => {
          saved = true
          return { relation: added, parties: {} }
        },
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: 'Add relation' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add relation' })
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Customer of NVDA' }))
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
    await userEvent.click(await screen.findByRole('option', { name: /MSFT/ }))
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Segment' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Hyperscaler' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(api.callsTo('POST /relations')).toHaveLength(1))
    expect(api.callsTo('POST /relations')[0]?.body).toEqual({ kind: 'supplies', from: { stockId: nvda.id }, to: { stockId: msft.id }, segment: 'hyperscaler' })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Added Microsoft as a customer'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actions for Microsoft as a customer' })).toHaveFocus())
  })

  it('TC-U-1545 Add outside company appears only without a name match', async () => {
    const api = new StubApi(
      base({
        'GET /outside-companies': { companies: [{ ...company('TSMC', 'TSM'), relationCount: 1 }] },
        [`GET /stocks/${nvda.id}/relations`]: read([], []),
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: 'Add relation' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add relation' })
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
    const search = await screen.findByPlaceholderText('Search stocks or type a name')
    await userEvent.type(search, 'tsmc')
    expect(await screen.findByRole('option', { name: /TSMC/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Add outside company/ })).not.toBeInTheDocument()
    await userEvent.clear(search)
    await userEvent.type(search, 'Foxconn')
    await userEvent.click(await screen.findByRole('option', { name: 'Add outside company "Foxconn"' }))
    expect(within(dialog).getByLabelText('Ticker (optional)')).toBeInTheDocument()
    expect(within(dialog).getByText('New')).toBeInTheDocument()
  })

  it('TC-U-1546 a 409 relation_exists offers Edit it', async () => {
    const d = dataset()
    const existing = d.relations[0] as Relation
    const api = new StubApi(
      base({
        'GET /outside-companies': { companies: [] },
        [`GET /stocks/${nvda.id}/relations`]: read(d.parties, d.relations),
        'POST /relations': () => {
          throw new ApiError(409, { code: 'relation_exists', existingRelationId: existing.id })
        },
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: 'Add relation' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add relation' })
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
    await userEvent.click(await screen.findByRole('option', { name: /MSFT|Microsoft/ }).catch(() => screen.findByPlaceholderText('Search stocks or type a name')))
    await userEvent.type(await screen.findByPlaceholderText('Search stocks or type a name'), 'TSMC')
    await userEvent.click(await screen.findByRole('option', { name: /TSMC/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(await within(dialog).findByText('This relation is already recorded.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Edit it' }))
    const editing = await screen.findByRole('dialog', { name: 'Edit relation' })
    expect(editing).toHaveTextContent('TSMC supplies NVDA')
    // Leave nothing open: a modal dialog locks the page for the next test.
    await userEvent.click(within(editing).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('TC-U-1547 delete with Undo restores the snapshot', async () => {
    const d = dataset()
    const snapshot = { relations: [d.relations[0]], companies: [{ id: 'c-ASML', name: 'ASML', tickerText: null, note: null, createdAt: STAMP, updatedAt: STAMP }] }
    const api = new StubApi(
      base({
        [`GET /stocks/${nvda.id}/relations`]: read(d.parties, d.relations),
        'DELETE /relations/:id': { snapshot },
        'POST /relations/restore': {},
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for TSMC as a supplier' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete relation' }))
    await waitFor(() => expect(toast).toHaveBeenCalled())
    const [text, options] = vi.mocked(toast).mock.calls.at(-1) as [string, { duration: number; action: { label: string; onClick: () => void } }]
    expect(text).toBe('Removed TSMC as a supplier ASML was removed too, as it had no other link.')
    expect(options.duration).toBe(5000)
    options.action.onClick()
    await waitFor(() => expect(api.callsTo('POST /relations/restore')).toHaveLength(1))
    expect(api.callsTo('POST /relations/restore')[0]?.body).toEqual({ snapshot })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Relation restored'))
  })

  it('TC-U-1548 the link dialog shows the dry-run figures before confirming', async () => {
    const d = dataset()
    const crwv = makeStock({ ticker: 'CRWV', name: 'CoreWeave', listIds: [] })
    const answer = deferred<{ moved: number; merged: number; dropped: number }>()
    const api = new StubApi(
      base({
        'GET /stocks': { items: [nvda, crwv] },
        'GET /outside-companies': { companies: [{ ...company('CoreWeave', 'CRWV'), relationCount: 2 }] },
        [`GET /stocks/${nvda.id}/relations`]: read([...d.parties, company('CoreWeave', 'CRWV')], [rel(self, { id: 'c-CoreWeave' }, { segment: 'neocloud' })]),
        'POST /outside-companies/:id/link': () => answer.promise,
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for CoreWeave as a customer' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Link to saved stock…' }))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Saved stock' }))
    await userEvent.click(await screen.findByRole('option', { name: /CRWV/ }))
    expect(await within(dialog).findByText('Counting what will move…')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Link and move' })).toBeDisabled()
    expect(api.callsTo('POST /outside-companies/c-CoreWeave/link')[0]?.body).toEqual({ stockId: crwv.id, dryRun: true })
    answer.resolve({ moved: 2, merged: 1, dropped: 0 })
    expect(await within(dialog).findByText(/2 relations move to CRWV, 1 merged with one CRWV already has, 0 dropped/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Link and move' })).toBeEnabled()
  })

  it('TC-U-1549 reads in Thai with no English outside names and tickers', async () => {
    const d = dataset()
    await i18n.changeLanguage('th')
    renderApp(`/stocks/${nvda.id}`, new StubApi(base({ [`GET /stocks/${nvda.id}/relations`]: read(d.parties, d.relations) })))
    expect(await screen.findByRole('heading', { level: 3, name: /^ซัพพลายเออร์\s*·/ })).toBeInTheDocument()
    const card = section()
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('ความสัมพันธ์')
    expect(within(card).getAllByText('สูงมาก').length).toBeGreaterThan(0)
    expect(within(card).getByText('ไฮเปอร์สเกลเลอร์')).toBeInTheDocument()
    const names = ['TSMC', 'Fabrinet', 'Wistron', 'Samsung Electronics', 'ASML', 'MU', 'Microsoft', 'Super Micro', 'Tesla', 'Advanced Micro Devices', 'CoreWeave', 'NVDA', 'Wafers + CoWoS', 'Sells EUV machines', 'MSFT', 'SMCI', 'TSLA', 'AMD', 'OEM']
    expect(englishLeaks(card, names).map((l) => `${l.where}: ${l.text}`)).toEqual([])
  })

  it('Add supplier of TSMC sends the supplier as the new relation and TSMC as its customer', async () => {
    const d = dataset()
    const added = rel(company('ASML'), d.tsmc)
    const api = new StubApi(
      base({
        'GET /outside-companies': { companies: [{ ...company('ASML'), relationCount: 1 }] },
        [`GET /stocks/${nvda.id}/relations`]: read(d.parties, d.relations),
        'POST /relations': { relation: added, parties: {} },
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for TSMC as a supplier' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Add supplier of TSMC' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add supplier of TSMC' })
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
    await userEvent.click(await screen.findByRole('option', { name: /ASML/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(api.callsTo('POST /relations')).toHaveLength(1))
    expect(api.callsTo('POST /relations')[0]?.body).toEqual({ kind: 'supplies', from: { companyId: 'c-ASML' }, to: { companyId: d.tsmc.id } })
  })

  it('Edit company saves only the changed fields and shows a taken name on the field', async () => {
    const d = dataset()
    let calls = 0
    const api = new StubApi(
      base({
        'GET /outside-companies': { companies: [{ ...company('TSMC'), relationCount: 3 }] },
        [`GET /stocks/${nvda.id}/relations`]: read(d.parties, d.relations),
        'PATCH /outside-companies/:id': () => {
          calls += 1
          if (calls === 1) throw new ApiError(409, { code: 'company_name_taken' })
          return { company: { ...company('TSMC Ltd'), id: d.tsmc.id } }
        },
      }),
    )
    renderApp(`/stocks/${nvda.id}`, api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for TSMC as a supplier' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit company' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit company' })
    expect(await within(dialog).findByText('Used in 3 relations.')).toBeInTheDocument()
    const name = within(dialog).getByLabelText('Name')
    await userEvent.type(name, ' Ltd')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Another outside company has this name.')).toBeInTheDocument()
    expect(api.callsTo('PATCH /outside-companies/c-TSMC')[0]?.body).toEqual({ name: 'TSMC Ltd' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Company updated'))
  })
})
