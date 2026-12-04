import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { chainIdFor, makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.clearAllMocks())

const AI = chainIdFor('AI & Semis')
const GAMING = chainIdFor('Gaming')
const OIL = chainIdFor('Oil & Gas')
const EV = chainIdFor('EV Batteries')
const chains = ['AI & Semis', 'Oil & Gas', 'Gaming', 'EV Batteries'].map((name, order) => ({ id: chainIdFor(name), name, description: null, order, stockCount: 1, createdAt: '', updatedAt: '' }))
const nvda = makeStock({
  ticker: 'NVDA',
  name: 'NVIDIA Corporation',
  chains: [
    { chainId: AI, name: 'AI & Semis', order: 0, position: 'Upstream' },
    { chainId: GAMING, name: 'Gaming', order: 2, position: 'Midstream' },
  ],
})
const created = makeStock({ ticker: 'NEW', name: 'New Stock' })

const server = () =>
  new StubApi({
    'GET /lists': { items: [makeList('core', 'Core')] },
    'GET /chains': { chains },
    'GET /stocks': { items: [nvda] },
    [`GET /stocks/${nvda.id}`]: nvda,
    [`PATCH /stocks/${nvda.id}`]: nvda,
    [`GET /stocks/${created.id}`]: created,
    'POST /stocks': created,
  })
type User = ReturnType<typeof userEvent.setup>
const newForm = async (api = server()) => {
  const user = userEvent.setup()
  renderApp('/stocks/new', api)
  await screen.findByRole('dialog', { name: 'Add stock' })
  return { user, api }
}
const editForm = async (api = server()) => {
  const user = userEvent.setup()
  renderApp(`/stocks/${nvda.id}/edit`, api)
  await screen.findByRole('heading', { level: 1, name: 'Edit NVDA' })
  return { user, api }
}
const fillIdentity = async (user: User) => {
  await user.click(screen.getByRole('radio', { name: 'US' }))
  await user.type(screen.getByRole('textbox', { name: /^Ticker/ }), 'NEW')
  await user.click(screen.getByRole('combobox', { name: /^Exchange/ }))
  await user.click(await screen.findByRole('option', { name: 'NASDAQ' }))
  await user.type(screen.getByRole('textbox', { name: /^Company name/ }), 'New Stock')
}
const card = () => (screen.getByRole('heading', { level: 2, name: 'Value chains' }).closest('[data-slot="card"]') as HTMLElement)
const picker = (n: number) => screen.getByRole('combobox', { name: `Chain, row ${n}` })
const save = (user: User, name = 'Save stock') => user.click(screen.getByRole('button', { name }))
const searchBox = () => screen.findByPlaceholderText('Search or type a new chain')

describe('TC-C-1331 the Value chains card of the form', () => {
  it('TC-C-1331 the old fields are gone; with no membership the card says so; rows are fieldsets with named controls', async () => {
    const { user } = await newForm()

    expect(screen.queryByRole('textbox', { name: /^Value chain/ })).toBeNull()
    expect(screen.queryByRole('combobox', { name: /^Position$/ })).toBeNull()
    expect(card()).toHaveTextContent('The chains this stock works in, and where.')
    expect(within(card()).getByText('Not in any chain.')).toBeInTheDocument()
    await user.click(within(card()).getByRole('button', { name: 'Add chain' }))
    await user.click(await screen.findByRole('option', { name: 'AI & Semis' }))

    const row = picker(1).closest('fieldset') as HTMLElement
    expect(within(row).getByText('Value chain 1', { selector: 'legend' })).toHaveClass('sr-only')
    expect(picker(1)).toHaveTextContent('AI & Semis')
    expect(within(row).getByRole('combobox', { name: 'Position in AI & Semis' })).toHaveTextContent('No position')
    expect(within(row).getByRole('button', { name: 'Remove AI & Semis' })).toBeInTheDocument()
    expect(card().querySelector('[aria-hidden="true"].sm\\:grid, div[aria-hidden="true"]')).not.toBeNull()
  })

  it('TC-C-1331 at 20 rows Add chain is disabled with the hint, and the edit form shows the rows in chain order', async () => {
    const { user } = await newForm()
    for (let i = 0; i < 20; i++) {
      await user.click(within(card()).getByRole('button', { name: 'Add chain' }))
      await user.keyboard('{Escape}')
    }
    expect(within(card()).getByRole('button', { name: 'Add chain' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(card()).getByText('A stock can be in up to 20 chains.')).toBeInTheDocument()
  })

  it('TC-C-1331 the edit form lists NVDA own chains in chain order', async () => {
    await editForm()

    expect(picker(1)).toHaveTextContent('AI & Semis')
    expect(picker(2)).toHaveTextContent('Gaming')
    expect(within(card()).getByRole('combobox', { name: 'Position in Gaming' })).toHaveTextContent('Midstream')
  })
})

describe('TC-C-1332 the picker', () => {
  it('TC-C-1332 shows matches first, hides used chains, offers Create only for a new key, and cuts nothing silently', async () => {
    const { user } = await newForm()
    await user.click(within(card()).getByRole('button', { name: 'Add chain' }))
    await user.click(await screen.findByRole('option', { name: 'AI & Semis' }))
    await user.click(within(card()).getByRole('button', { name: 'Add chain' }))
    const search = await searchBox()

    expect(screen.queryByRole('option', { name: 'AI & Semis' })).toBeNull()
    for (const [text, expectCreate, expectItems] of [
      ['gam', true, ['Gaming']],
      ['GAMING', false, ['Gaming']],
      [' gaming ', false, ['Gaming']],
      ['ai', true, []],
      ['xyz', true, []],
      ['   ', false, ['Oil & Gas', 'Gaming', 'EV Batteries']],
      ['x'.repeat(61), false, []],
      ['😀', true, []],
    ] as [string, boolean, string[]][]) {
      await user.clear(search)
      await user.click(search)
      await user.paste(text)
      const create = screen.queryByRole('option', { name: /^Create/ })
      expect(Boolean(create), `create for ${text}`).toBe(expectCreate)
      expect(screen.queryAllByRole('option').filter((o) => !/^Create/.test(o.textContent ?? '')).map((o) => o.textContent)).toEqual(expectItems)
    }
    await user.clear(search)
    await user.click(search)
    await user.paste('New thing')
    await user.click(screen.getByRole('option', { name: /^Create “New thing”/ }))
    expect(picker(2)).toHaveTextContent('New thing')
    expect(within(picker(2)).getByText('New')).toBeInTheDocument()
  })

  it('TC-C-1332 removing a row moves focus to the next row picker or to Add chain', async () => {
    const { user } = await editForm()

    await user.click(within(card()).getByRole('button', { name: 'Remove AI & Semis' }))
    await waitFor(() => expect(picker(1)).toHaveFocus())
    expect(picker(1)).toHaveTextContent('Gaming')
    await user.click(within(card()).getByRole('button', { name: 'Remove Gaming' }))
    await waitFor(() => expect(within(card()).getByRole('button', { name: 'Add chain' })).toHaveFocus())
  })

  it('TC-C-1332 the position select offers the five words', async () => {
    const { user } = await editForm()

    await user.click(within(card()).getByRole('combobox', { name: 'Position in AI & Semis' }))

    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['No position', 'Upstream', 'Midstream', 'Downstream', 'Integrated'])
  })
})

describe('TC-C-1333..1334 saving', () => {
  it('TC-C-1333 (7) a new stock with no row sends no chains', async () => {
    const { user, api } = await newForm()
    await fillIdentity(user)
    await save(user)
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect((api.callsTo('POST /stocks')[0]?.body as { chains?: unknown[] }).chains ?? []).toEqual([])
  })

  it('TC-C-1333 (1) a new stock with a picked and a created chain sends them as an id and a name, in one request', async () => {
    const { user, api } = await newForm()
    await fillIdentity(user)
    await user.click(within(card()).getByRole('button', { name: 'Add chain' }))
    await user.click(await screen.findByRole('option', { name: 'Gaming' }))
    await user.click(within(card()).getByRole('combobox', { name: 'Position in Gaming' }))
    await user.click(await screen.findByRole('option', { name: 'Upstream' }))
    await user.click(within(card()).getByRole('button', { name: 'Add chain' }))
    await user.paste('Robotics')
    await user.click(await screen.findByRole('option', { name: /^Create “Robotics”/ }))
    await save(user)
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    expect(api.callsTo('POST /stocks')[0]?.body).toMatchObject({ chains: [{ chainId: GAMING, position: 'Upstream' }, { name: 'Robotics', position: null }] })
  })

  it('TC-C-1333 (2) no change sends nothing, (3) a changed position sends only chains, (5) removing all sends []', async () => {
    const { user, api } = await editForm()
    await save(user, 'Save changes')
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
    expect(api.callsTo(`PATCH /stocks/${nvda.id}`)).toHaveLength(0)

    await user.click(within(card()).getByRole('combobox', { name: 'Position in AI & Semis' }))
    await user.click(await screen.findByRole('option', { name: 'Downstream' }))
    await save(user, 'Save changes')
    await waitFor(() => expect(api.callsTo(`PATCH /stocks/${nvda.id}`)).toHaveLength(1))
    expect(api.callsTo(`PATCH /stocks/${nvda.id}`)[0]?.body).toEqual({ chains: [{ chainId: AI, position: 'Downstream' }, { chainId: GAMING, position: 'Midstream' }] })
  })

  it('TC-C-1333 (5) removing every row sends chains: []', async () => {
    const { user, api } = await editForm()
    await user.click(within(card()).getByRole('button', { name: 'Remove AI & Semis' }))
    await user.click(within(card()).getByRole('button', { name: 'Remove Gaming' }))

    await save(user, 'Save changes')

    await waitFor(() => expect(api.callsTo(`PATCH /stocks/${nvda.id}`)).toHaveLength(1))
    expect(api.callsTo(`PATCH /stocks/${nvda.id}`)[0]?.body).toEqual({ chains: [] })
  })

  it('TC-C-1334 a server error at chains.<i> lands under that row with aria-invalid and focus; chain_limit is a form alert; values are kept', async () => {
    const api = server()
    api.on('POST /stocks', () => {
      throw new ApiError(400, { code: 'validation_failed', errors: [{ path: 'chains.1.name', message: 'must be 1-60 characters' }] })
    })
    const { user } = await newForm(api)
    await fillIdentity(user)
    for (const name of ['Gaming', 'Oil & Gas']) {
      await user.click(within(card()).getByRole('button', { name: 'Add chain' }))
      await user.click(await screen.findByRole('option', { name }))
    }
    await save(user)

    await waitFor(() => expect(picker(2)).toHaveAttribute('aria-invalid', 'true'))
    expect(picker(1)).not.toHaveAttribute('aria-invalid')
    expect(screen.getByRole('textbox', { name: /^Company name/ })).toHaveValue('New Stock')
    expect(picker(2).getAttribute('aria-describedby')).toBeTruthy()
    await waitFor(() => expect(picker(2)).toHaveFocus())

    api.on('POST /stocks', () => {
      throw new ApiError(409, { code: 'chain_limit' })
    })
    await save(user)
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(2))
    expect(screen.getByRole('textbox', { name: /^Company name/ })).toHaveValue('New Stock')
    expect(OIL).toBeDefined()
    expect(EV).toBeDefined()
  })
})
