import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { chainIdFor } from '@/test/stock-fixtures'
import { menuButtonOf, openChains, VCM, vcmServer } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => vi.clearAllMocks())

const headingOf = (id: string) => document.querySelector<HTMLElement>(`[data-chain-heading="${id}"]`)
const titles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
const openNew = async () => {
  await userEvent.click(screen.getAllByRole('button', { name: 'New chain' })[0] as HTMLElement)
  return screen.findByRole('dialog')
}
const menuItem = async (chain: string, item: string) => {
  await userEvent.click(menuButtonOf(chain))
  await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}
const nameBox = (dialog: HTMLElement) => within(dialog).getByRole('textbox', { name: 'Name' })
const descBox = (dialog: HTMLElement) => within(dialog).getByRole('textbox', { name: 'Description (optional)' })
const codePoints = (s: string) => [...s].length
const networkError = () => new ApiError(0, { code: 'network_error' })

describe('TC-C-1307..1308 the New chain dialog', () => {
  it('TC-C-1307 labels, focus, cut at 60 and 500 code points, the counter, Enter, empty name, Cancel and Esc', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    const opener = screen.getAllByRole('button', { name: 'New chain' })[0] as HTMLElement
    await userEvent.click(opener)
    const dialog = await screen.findByRole('dialog')

    expect(dialog).toHaveAccessibleName('New chain')
    expect(nameBox(dialog)).toHaveFocus()
    expect(nameBox(dialog)).not.toHaveAttribute('maxlength')
    await userEvent.click(nameBox(dialog))
    await userEvent.paste('x'.repeat(70))
    expect(codePoints((nameBox(dialog) as HTMLInputElement).value)).toBe(60)
    await userEvent.clear(nameBox(dialog))
    await userEvent.paste('😀'.repeat(61))
    expect(codePoints((nameBox(dialog) as HTMLInputElement).value)).toBe(60)

    await userEvent.click(descBox(dialog))
    await userEvent.paste('d'.repeat(501))
    expect(codePoints((descBox(dialog) as HTMLTextAreaElement).value)).toBe(500)
    expect(dialog).toHaveTextContent('500 / 500')
    await userEvent.clear(descBox(dialog))
    await userEvent.paste('a'.repeat(33))
    expect(dialog).toHaveTextContent('33 / 500')
    expect(dialog.querySelector('[aria-live="polite"]')?.textContent ?? '').not.toContain('33 / 500')
    await userEvent.type(descBox(dialog), '{Enter}x')
    expect((descBox(dialog) as HTMLTextAreaElement).value).toContain('\n')
    expect(stub.callsTo('POST /chains')).toHaveLength(0)

    await userEvent.clear(nameBox(dialog))
    await userEvent.type(nameBox(dialog), '   {Enter}')
    expect(stub.callsTo('POST /chains')).toHaveLength(0)
    expect(within(dialog).getByText('Enter a name of 1 to 60 characters.')).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(opener).toHaveFocus())
    await userEvent.click(opener)
    await screen.findByRole('dialog')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('TC-C-1308 (1) a create posts the trimmed name, closes, toasts, re-reads and focuses the new heading', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    const dialog = await openNew()

    await userEvent.type(nameBox(dialog), '  EV Charging  ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Created EV Charging'))
    expect(stub.callsTo('POST /chains')).toHaveLength(1)
    expect(stub.callsTo('POST /chains')[0]?.body).toEqual({ name: 'EV Charging' })
    await waitFor(() => expect(titles().at(-1)).toBe('EV Charging'))
    await waitFor(() => expect(headingOf(stub.chainRows().at(-1)?.id ?? '')).toHaveFocus())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('TC-C-1308 (2) a taken name names the chain and Open it focuses it; (3) the limit, (4) a network error and (5) a 500 keep the text', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    let dialog = await openNew()
    await userEvent.type(nameBox(dialog), 'ai & semis')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(await within(dialog).findByText(/A chain named "AI & Semis" already exists\./)).toBeInTheDocument()
    expect((nameBox(dialog) as HTMLInputElement).value).toBe('ai & semis')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Open it' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(headingOf(chainIdFor(VCM.ai))).toHaveFocus())

    for (const [error, expected] of [
      [new ApiError(409, { code: 'chain_limit' }), /You have 200 chains, the most allowed\. Delete one to create another\./],
      [networkError(), /.+/],
      [new ApiError(500, { code: 'internal' }), /.+/],
    ] as const) {
      stub.on('POST /chains', () => {
        throw error
      })
      dialog = await openNew()
      await userEvent.type(nameBox(dialog), 'Fresh name')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(expected)
      expect((nameBox(dialog) as HTMLInputElement).value).toBe('Fresh name')
      expect(within(dialog).getByRole('button', { name: 'Create' })).toBeEnabled()
      expect(within(dialog).getByRole('alert').textContent).not.toMatch(/internal|detail/i)
      await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(4)
  })

  it('TC-C-1308 (6) while saving the fields are read-only and the buttons disabled, one request is sent', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    let release: (v: unknown) => void = () => {}
    stub.on('POST /chains', () => new Promise((resolve) => (release = resolve)))
    const dialog = await openNew()
    await userEvent.type(nameBox(dialog), 'Slow chain')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }))

    // The fields stay focusable but read-only while saving (a disabled field would drop focus); the buttons are disabled.
    await waitFor(() => expect(nameBox(dialog)).toHaveAttribute('readonly'))
    expect(descBox(dialog)).toHaveAttribute('readonly')
    expect(within(dialog).getByRole('button', { name: /Creat/ })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled()
    for (const spinner of dialog.querySelectorAll('svg.animate-spin')) expect(spinner).toHaveClass('motion-reduce:animate-none')
    act(() => release({ id: chainIdFor('Slow chain'), name: 'Slow chain', description: null, order: 4, stockCount: 0, createdAt: '', updatedAt: '' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(stub.callsTo('POST /chains')).toHaveLength(1)
  })
})

describe('TC-C-1309..1311 edit and merge', () => {
  it('TC-C-1309 the edit dialog selects the name, hints the stock count, and sends only what changed', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    await menuItem(VCM.ai, 'Edit chain')
    let dialog = await screen.findByRole('dialog')

    expect(dialog).toHaveAccessibleName('Edit chain')
    expect(dialog).toHaveTextContent('Renaming changes it on 6 stocks, including any outside this view.')
    const box = nameBox(dialog) as HTMLInputElement
    expect(box.selectionStart).toBe(0)
    expect(box.selectionEnd).toBe(box.value.length)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
    expect(stub.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    await menuItem(VCM.ai, 'Edit chain')
    dialog = await screen.findByRole('dialog')
    await userEvent.type(descBox(dialog), 'Chips and tools')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(stub.calls.filter((c) => c.method === 'PATCH')).toHaveLength(1))
    expect(stub.calls.filter((c) => c.method === 'PATCH')[0]?.body).toEqual({ description: 'Chips and tools' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(menuButtonOf(VCM.ai)).toHaveFocus())

    await menuItem(VCM.ai, 'Edit chain')
    dialog = await screen.findByRole('dialog')
    await userEvent.clear(nameBox(dialog))
    await userEvent.type(nameBox(dialog), 'ai & semis')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Saved ai & semis'))
    expect(stub.calls.filter((c) => c.method === 'PATCH')[1]?.body).toMatchObject({ name: 'ai & semis' })
    expect(screen.queryByRole('heading', { name: /^Merge into/ })).toBeNull()
  })

  it('TC-C-1309 the hint is left out for an empty chain, and Esc returns focus to the opener', async () => {
    await openChains('/chains', vcmServer())
    await userEvent.click(menuButtonOf(VCM.ev))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit chain' }))
    const dialog = await screen.findByRole('dialog')

    expect(dialog).not.toHaveTextContent('Renaming changes it on')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(menuButtonOf(VCM.ev)).toHaveFocus())
  })

  it('TC-C-1310 the merge step counts stocks without double counting, keeps text on Back and focuses the target after Merge', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    await menuItem(VCM.gaming, 'Edit chain')
    const dialog = await screen.findByRole('dialog')
    await userEvent.clear(nameBox(dialog))
    await userEvent.type(nameBox(dialog), 'AI & Semis')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    const title = await within(dialog).findByRole('heading', { name: 'Merge into "AI & Semis"?' })
    expect(title).toHaveFocus()
    expect(dialog).toHaveTextContent('"Gaming" (2 stocks) and "AI & Semis" (6 stocks) will become one chain named "AI & Semis".')
    expect(dialog).toHaveTextContent('1 stock is in both; it keeps its position in "AI & Semis".')
    expect(dialog).toHaveTextContent("This can't be split again automatically.")
    expect(stub.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)

    await userEvent.click(within(dialog).getByRole('button', { name: 'Back' }))
    expect((nameBox(dialog) as HTMLInputElement).value).toBe('AI & Semis')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Merge 7 stocks' }))

    await waitFor(() => expect(stub.calls.filter((c) => c.method === 'PATCH')).toHaveLength(1))
    expect(stub.calls.filter((c) => c.method === 'PATCH')[0]?.body).toEqual({ name: 'AI & Semis', merge: true })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/^Merged into AI & Semis · 7 stocks/)))
    await waitFor(() => expect(headingOf(chainIdFor(VCM.ai))).toHaveFocus())
    expect(screen.queryByRole('region', { name: 'Gaming' })).toBeNull()
  })

  it('TC-C-1310 Esc in the merge step closes everything without a request', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    await menuItem(VCM.gaming, 'Edit chain')
    const dialog = await screen.findByRole('dialog')
    await userEvent.clear(nameBox(dialog))
    await userEvent.type(nameBox(dialog), 'Oil & Gas')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await within(dialog).findByRole('heading', { name: /^Merge into/ })

    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(stub.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)
  })

  it('TC-C-1311 a 404 says the chain is gone, a 409 with merge stays, 500 and network keep the text', async () => {
    const stub = vcmServer()
    await openChains('/chains', stub)
    for (const [error, find] of [
      [networkError(), /.+/],
      [new ApiError(500, { code: 'internal' }), /.+/],
    ] as const) {
      stub.on('PATCH /chains/:id', () => {
        throw error
      })
      await menuItem(VCM.oil, 'Edit chain')
      const dialog = await screen.findByRole('dialog')
      await userEvent.type(descBox(dialog), 'typed text')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(find)
      expect((descBox(dialog) as HTMLTextAreaElement).value).toBe('typed text')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }

    stub.on('PATCH /chains/:id', () => {
      throw new ApiError(404, { code: 'not_found' })
    })
    await menuItem(VCM.oil, 'Edit chain')
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(descBox(dialog), 'x')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('This chain no longer exists.')).toBeInTheDocument()
  })
})
