import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { chainIdFor, makeList, makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

const a = chainIdFor('AI & Semis')
const b = chainIdFor('Gaming')
const chains = [
  { id: a, name: 'AI & Semis', description: null, order: 0, stockCount: 1, createdAt: '', updatedAt: '' },
  { id: b, name: 'Gaming', description: null, order: 1, stockCount: 1, createdAt: '', updatedAt: '' },
]
const created = makeStock({ ticker: 'NVDA', name: 'NVIDIA Corporation' })

beforeEach(() => {
  vi.mocked(toast.success).mockClear()
})

type User = ReturnType<typeof userEvent.setup>

function newApi(post: unknown = created) {
  return new StubApi({
    'GET /lists': { items: [makeList('core', 'Core holdings')] },
    'GET /chains': { chains },
    'GET /stocks': { items: [] },
    [`GET /stocks/${created.id}`]: created,
    'POST /stocks': post,
  })
}

async function openNew(api = newApi()) {
  const user = userEvent.setup()
  const view = renderApp('/stocks/new', api)
  await screen.findByRole('dialog', { name: 'Add stock' })
  return { user, api, ...view }
}

async function fillIdentity(user: User) {
  await user.click(screen.getByRole('radio', { name: 'US' }))
  await user.type(screen.getByRole('textbox', { name: /^Ticker/ }), 'NVDA')
  await user.click(screen.getByRole('combobox', { name: /^Exchange/ }))
  await user.click(await screen.findByRole('option', { name: 'NASDAQ' }))
  await user.type(screen.getByRole('textbox', { name: /^Company name/ }), 'NVIDIA Corporation')
}

const addChain = (user: User) => user.click(screen.getByRole('button', { name: 'Add chain' }))
const picker = (n: number) => screen.getByRole('combobox', { name: `Chain, row ${n}` })
async function setPosition(user: User, name: RegExp | string, option: string) {
  await user.click(screen.getByRole('combobox', { name }))
  await user.click(await screen.findByRole('option', { name: option }))
}
const save = (user: User) => user.click(screen.getByRole('button', { name: 'Save stock' }))

describe('stock form: value chains', () => {
  it('TC-U-1390: create sends chains by id and by name', async () => {
    const { user, api } = await openNew()
    await fillIdentity(user)
    await addChain(user)
    await user.click(await screen.findByRole('option', { name: 'AI & Semis' }))
    await setPosition(user, /^Position in AI & Semis/, 'Upstream')
    await addChain(user)
    await user.type(await screen.findByPlaceholderText('Search or type a new chain'), 'Gaming2')
    await user.click(await screen.findByRole('option', { name: /Create “Gaming2”/ }))
    expect(screen.getByText('New')).toBeInTheDocument()
    await setPosition(user, /^Position in Gaming2/, 'Midstream')
    await save(user)
    await waitFor(() => expect(api.callsTo('POST /stocks')).toHaveLength(1))
    const sent = api.callsTo('POST /stocks').at(-1)?.body as Record<string, unknown> | undefined
    expect(sent?.chains).toEqual([
      { chainId: a, position: 'Upstream' },
      { name: 'Gaming2', position: 'Midstream' },
    ])
  })

  it('TC-U-1391: the picker hides used chains and offers Create only for a new key', async () => {
    const { user } = await openNew()
    await addChain(user)
    await user.click(await screen.findByRole('option', { name: 'AI & Semis' }))
    await addChain(user)
    const search = await screen.findByPlaceholderText('Search or type a new chain')
    expect(screen.queryByRole('option', { name: 'AI & Semis' })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Gaming' })).toBeInTheDocument()
    await user.type(search, 'ai & semis')
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    await user.clear(search)
    await user.type(search, 'gam')
    expect(screen.getByRole('option', { name: 'Gaming' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Create “gam”/ })).toBeInTheDocument()
    await user.clear(search)
    await user.type(search, 'Chips')
    expect(screen.getByRole('option', { name: /Create “Chips”/ })).toBeInTheDocument()
  })

  it('TC-U-1393: the row limit disables Add chain and removing a row moves focus to the next row', async () => {
    const { user } = await openNew()
    for (let i = 0; i < 20; i++) {
      await addChain(user)
      await user.keyboard('{Escape}')
    }
    expect(screen.getByRole('button', { name: 'Add chain' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('A stock can be in up to 20 chains.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove row 3' }))
    await waitFor(() => expect(picker(3)).toHaveFocus())
    expect(screen.getAllByRole('combobox', { name: /^Chain, row/ })).toHaveLength(19)
  })

  it('TC-U-1394: a server error lands on its row', async () => {
    const api = newApi()
    api.on('POST /stocks', () => {
      throw new ApiError(400, { code: 'validation_failed', errors: [{ path: 'chains.1.chainId', message: 'names a chain that is already listed' }] })
    })
    const { user } = await openNew(api)
    await fillIdentity(user)
    await addChain(user)
    await user.click(await screen.findByRole('option', { name: 'AI & Semis' }))
    await addChain(user)
    await user.click(await screen.findByRole('option', { name: 'Gaming' }))
    await save(user)
    await waitFor(() => expect(picker(2)).toHaveAttribute('aria-invalid', 'true'))
    expect(picker(1)).not.toHaveAttribute('aria-invalid')
  })

  it('a row with no chain chosen is refused before sending', async () => {
    const { user, api } = await openNew()
    await fillIdentity(user)
    await addChain(user)
    await user.keyboard('{Escape}')
    await save(user)
    expect(await screen.findByText('Choose a chain.')).toBeInTheDocument()
    expect(api.callsTo('POST /stocks')).toHaveLength(0)
    expect(picker(1)).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('stock form: value chains on edit', () => {
  const stock = makeStock({
    ticker: 'NVDA',
    name: 'NVIDIA Corporation',
    chains: [{ chainId: a, name: 'AI & Semis', order: 0, position: 'Upstream' }],
  })
  const editApi = () =>
    new StubApi({
      [`GET /stocks/${stock.id}`]: stock,
      [`PATCH /stocks/${stock.id}`]: { ...stock, name: 'Renamed' },
      'GET /stocks': { items: [stock] },
      'GET /lists': { items: [] },
      'GET /chains': { chains },
    })

  it('TC-U-1392: edit sends chains only when they changed', async () => {
    const api = editApi()
    const user = userEvent.setup()
    renderApp(`/stocks/${stock.id}/edit`, api)
    await screen.findByRole('heading', { level: 1, name: 'Edit NVDA' })
    expect(picker(1)).toHaveTextContent('AI & Semis')
    const name = screen.getByRole('textbox', { name: /^Company name/ })
    await user.clear(name)
    await user.type(name, 'Renamed')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.callsTo(`PATCH /stocks/${stock.id}`)).toHaveLength(1))
    expect(api.callsTo(`PATCH /stocks/${stock.id}`)[0]?.body).not.toHaveProperty('chains')
  })

  it('TC-U-1392: a changed position sends the chains', async () => {
    const api = editApi()
    const user = userEvent.setup()
    renderApp(`/stocks/${stock.id}/edit`, api)
    await screen.findByRole('heading', { level: 1, name: 'Edit NVDA' })
    await setPosition(user, /^Position in AI & Semis/, 'Downstream')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.callsTo(`PATCH /stocks/${stock.id}`)).toHaveLength(1))
    expect(api.callsTo(`PATCH /stocks/${stock.id}`)[0]?.body).toEqual({ chains: [{ chainId: a, position: 'Downstream' }] })
  })
})

describe('stock page: value chains card', () => {
  it('TC-U-1395: lists chains with links, or says the stock is in none', async () => {
    const s = makeStock({
      ticker: 'NVDA',
      chains: [
        { chainId: b, name: 'Gaming', order: 0, position: null },
        { chainId: a, name: 'AI & Semis', order: 1, position: 'Upstream' },
      ],
    })
    const none = makeStock({ ticker: 'MSFT' })
    for (const stock of [s, none]) {
      const api = new StubApi({ [`GET /stocks/${stock.id}`]: stock, 'GET /lists': { items: [] }, [`GET /stocks/${stock.id}/theses`]: { items: [] } })
      const view = renderApp(`/stocks/${stock.id}`, api)
      const card = (await screen.findByRole('heading', { level: 2, name: 'Value chains' })).closest('[data-slot="card"]') as HTMLElement
      if (stock === s) {
        const links = within(card).getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('/chains'))
        expect(links.map((l) => l.textContent)).toEqual(['GamingNo position', 'AI & SemisUpstream'])
        expect(links.map((l) => l.getAttribute('href'))).toEqual([`/chains?view=graph&chain=${b}`, `/chains?view=graph&chain=${a}`])
      } else {
        expect(within(card).getByText('Not in any chain.')).toBeInTheDocument()
      }
      view.unmount()
    }
  })
})
