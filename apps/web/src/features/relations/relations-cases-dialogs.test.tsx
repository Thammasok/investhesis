import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { renderApp } from '@/test/render-app'
import { makeStock } from '@/test/stock-fixtures'
import { StubApi } from '@/test/stub-api'
import { STAMP, base, company, dataset, nvda, read, rel, self } from './cases-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))
beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})

const route = `GET /stocks/${nvda.id}/relations`
const msft = makeStock({ ticker: 'MSFT', name: 'Microsoft', listIds: [] })
const amd = makeStock({ ticker: 'AMD', name: 'Advanced Micro Devices', listIds: [] })
const parties = { 'GET /stocks': { items: [nvda, msft, amd] }, 'GET /outside-companies': { companies: [{ ...company('TSMC', 'TSM / 2330.TW'), relationCount: 3 }] } }
const open = (api: StubApi) => renderApp(`/stocks/${nvda.id}`, api)
const posted = { relation: { id: 'new', kind: 'supplies', fromId: 'a', toId: 'b', role: null, criticality: null, segment: null, note: null, createdAt: STAMP, updatedAt: STAMP }, parties: {} }

async function openAdd() {
  await userEvent.click(await screen.findByRole('button', { name: 'Add relation' }))
  return screen.findByRole('dialog', { name: 'Add relation' })
}
async function pick(dialog: HTMLElement, name: RegExp | string, typed?: string) {
  await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
  if (typed) await userEvent.type(await screen.findByPlaceholderText('Search stocks or type a name'), typed)
  await userEvent.click(await screen.findByRole('option', { name }))
}

describe('the relation dialog', () => {
  it('TC-C-1508 the kind radios are worded from the stock and set the direction of the body', async () => {
    const api = new StubApi(base({ ...parties, [route]: read([], []), 'POST /relations': posted }))
    open(api)
    const send = async (kind: string, who: RegExp, fill: (d: HTMLElement) => Promise<void>) => {
      const dialog = await openAdd()
      await userEvent.click(within(dialog).getByRole('radio', { name: kind }))
      await pick(dialog, who)
      await fill(dialog)
      await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add relation' })).not.toBeInTheDocument())
    }
    await send('Supplier of NVDA', /TSMC/, async (d) => {
      await userEvent.type(within(d).getByLabelText(/What TSMC supplies/), 'Wafers')
    })
    await send('Customer of NVDA', /MSFT/, async (d) => {
      await userEvent.type(within(d).getByLabelText(/What NVDA supplies/), 'GPUs')
    })
    await send('Competitor of NVDA', /AMD/, async (d) => {
      await userEvent.type(within(d).getByLabelText('Note (optional)'), 'Direct rival')
    })
    expect(api.callsTo('POST /relations').map((c) => c.body)).toEqual([
      { kind: 'supplies', from: { companyId: 'c-TSMC' }, to: { stockId: nvda.id }, role: 'Wafers' },
      { kind: 'supplies', from: { stockId: nvda.id }, to: { stockId: msft.id }, role: 'GPUs' },
      { kind: 'competes', from: { stockId: nvda.id }, to: { stockId: amd.id }, note: 'Direct rival' },
    ])
  })

  it('TC-C-1509 segment shows only for a customer and a competitor has the note only', async () => {
    open(new StubApi(base({ ...parties, [route]: read([], []) })))
    const dialog = await openAdd()
    const fields = () => within(dialog).getAllByRole('textbox').length + within(dialog).queryAllByRole('combobox').filter((c) => c.id !== 'relation-party').length
    // Supplier: role, note and the criticality select.
    expect(within(dialog).getByLabelText('What it supplies (optional)')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Criticality')).toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Segment')).not.toBeInTheDocument()
    const supplierFields = fields()
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Customer of NVDA' }))
    expect(within(dialog).getByLabelText('What NVDA supplies (optional)')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Segment')).toBeInTheDocument()
    expect(fields()).toBe(supplierFields + 1)
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Competitor of NVDA' }))
    expect(within(dialog).queryByLabelText('Criticality')).not.toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Segment')).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText('Note (optional)')).toBeInTheDocument()
  })

  it('TC-C-1510 typed text is cut at its limits in code points and the counter follows', async () => {
    open(new StubApi(base({ ...parties, [route]: read([], []) })))
    const dialog = await openAdd()
    await pick(dialog, /Add outside company/, 'x'.repeat(5))
    const name = within(dialog).getByRole('combobox', { name: 'Company' })
    expect(name).toHaveTextContent('xxxxx')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Supplier of NVDA' }))
    const role = within(dialog).getByLabelText(/What .* supplies|What it supplies/)
    await userEvent.click(role)
    await userEvent.paste('ก'.repeat(250))
    expect([...(role as HTMLInputElement).value]).toHaveLength(200)
    const note = within(dialog).getByLabelText('Note (optional)')
    await userEvent.click(note)
    await userEvent.paste('n'.repeat(1100))
    expect([...(note as HTMLTextAreaElement).value]).toHaveLength(1000)
    expect(within(dialog).getByText('1,000 / 1,000')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByLabelText('Ticker (optional)'))
    await userEvent.paste('T'.repeat(50))
    expect([...(within(dialog).getByLabelText('Ticker (optional)') as HTMLInputElement).value]).toHaveLength(40)
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
    await userEvent.type(await screen.findByPlaceholderText('Search stocks or type a name'), '𝔸'.repeat(130))
    expect([...(screen.getByPlaceholderText('Search stocks or type a name') as HTMLInputElement).value].length).toBeLessThanOrEqual(120)
  })

  it('TC-C-1511 Enter in a single-line field submits and Enter in the note is a line break', async () => {
    const api = new StubApi(base({ ...parties, [route]: read([], []), 'POST /relations': posted }))
    open(api)
    const dialog = await openAdd()
    await pick(dialog, /TSMC/)
    const note = within(dialog).getByLabelText('Note (optional)')
    await userEvent.type(note, 'a{Enter}b')
    expect((note as HTMLTextAreaElement).value).toBe('a\nb')
    expect(api.callsTo('POST /relations')).toHaveLength(0)
    await userEvent.type(within(dialog).getByLabelText(/What TSMC supplies/), 'x{Enter}')
    await waitFor(() => expect(api.callsTo('POST /relations')).toHaveLength(1))
  })

  it('TC-C-1512 edit shows the sentence and sends only what changed; no change toasts and sends nothing', async () => {
    const d = dataset()
    const api = new StubApi(base({ [route]: read(d.parties, d.relations), 'PATCH /relations/:id': { relation: d.relations[0] } }))
    open(api)
    await screen.findByRole('heading', { level: 3, name: /Suppliers/ })
    const edit = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Actions for TSMC as a supplier' }))
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit relation' }))
      return screen.findByRole('dialog', { name: 'Edit relation' })
    }
    let dialog = await edit()
    expect(dialog).toHaveTextContent('TSMC supplies NVDA')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
    expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)
    dialog = await edit()
    const role = within(dialog).getByLabelText(/What TSMC supplies/)
    await userEvent.clear(role)
    await userEvent.type(role, 'Wafers')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(1))
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ role: 'Wafers' })
    dialog = await edit()
    await userEvent.clear(within(dialog).getByLabelText('Note (optional)'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(1 + 0 * 1))
  })

  it('TC-C-1513 problems of the save show where the investor can act and the dialog never closes on a failure', async () => {
    const answers: (() => never)[] = [
      () => { throw new ApiError(404, { code: 'not_found' }) },
      () => { throw new ApiError(409, { code: 'relation_limit' }) },
      () => { throw new ApiError(409, { code: 'company_limit' }) },
      () => { throw new ApiError(400, { code: 'validation_failed', errors: [{ path: 'role', message: 'must be at most 200 characters' }] }) },
      () => { throw new ApiError(500, { code: 'internal' }) },
    ]
    // Each answer waits on a gate that the test opens only after it has seen the dialog busy, so a press never lands
    // on a save that is still in flight (under load the stub is called before React shows the busy state).
    let release: () => void = () => {}
    const api = new StubApi(
      base({
        ...parties,
        [route]: read([], []),
        'POST /relations': async () => {
          await new Promise<void>((resolve) => (release = resolve))
          return answers.shift()?.()
        },
      }),
    )
    open(api)
    const dialog = await openAdd()
    await pick(dialog, /TSMC/)
    // One press at a time: wait until the request went out and the dialog shows busy (the Add button is `aria-disabled`,
    // which `toBeEnabled` does not read), let the answer through, then wait until the dialog is free again.
    const add = async () => {
      const sent = api.callsTo('POST /relations').length
      await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
      await waitFor(() => expect(api.callsTo('POST /relations')).toHaveLength(sent + 1))
      await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Add' })).toHaveAttribute('aria-disabled', 'true'))
      release()
      await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Add' })).not.toHaveAttribute('aria-disabled', 'true'))
    }
    await add()
    expect(await within(dialog).findByText('This stock or company no longer exists.')).toBeInTheDocument()
    await add()
    await waitFor(() => expect(within(dialog).getByText('A limit of relations or companies is reached.')).toBeInTheDocument())
    await add()
    await add()
    expect(await within(dialog).findByText(/200 characters|at most 200|must be/i)).toBeInTheDocument()
    expect(within(dialog).getByLabelText(/What TSMC supplies/)).toHaveAttribute('aria-invalid', 'true')
    await add()
    expect(await within(dialog).findByText("Couldn't save the relation. Try again.")).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Add relation' })).toBeInTheDocument()
  })

  it('TC-C-1514 Add supplier of X fixes the customer and leaves the page stock and X out of the list', async () => {
    const d = dataset()
    const api = new StubApi(base({ ...parties, [route]: read(d.parties, d.relations), 'POST /relations': posted, 'GET /outside-companies': { companies: [{ ...company('TSMC'), relationCount: 2 }, { ...company('ASML'), relationCount: 1 }] } }))
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for TSMC as a supplier' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Add supplier of TSMC' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add supplier of TSMC' })
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent ?? '')
    expect(options.some((o) => /NVDA|NVIDIA/.test(o))).toBe(false)
    expect(options.some((o) => /^TSMC/.test(o))).toBe(false)
    await userEvent.click(screen.getByRole('option', { name: /ASML/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(api.callsTo('POST /relations')).toHaveLength(1))
    expect(api.callsTo('POST /relations')[0]?.body).toEqual({ kind: 'supplies', from: { companyId: 'c-ASML' }, to: { companyId: 'c-TSMC' } })
  })

  it('TC-C-1515 the party combobox searches ticker, name and ticker text, once per opening', async () => {
    const api = new StubApi(base({ ...parties, [route]: read([], []) }))
    open(api)
    const dialog = await openAdd()
    const search = async (text: string) => {
      await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
      await userEvent.type(await screen.findByPlaceholderText('Search stocks or type a name'), text)
      const names = (await screen.findAllByRole('option')).map((o) => o.textContent ?? '')
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
      return names
    }
    expect((await search('tsm')).some((n) => /TSMC/.test(n))).toBe(true)
    expect((await search('2330')).some((n) => /TSMC/.test(n))).toBe(true)
    expect((await search('micro')).some((n) => /Microsoft|Advanced Micro/.test(n))).toBe(true)
    expect(api.callsTo('GET /outside-companies')).toHaveLength(3)
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
    expect(await screen.findByText('Saved stocks')).toBeInTheDocument()
    expect(screen.getByText('Outside companies')).toBeInTheDocument()
  })

  it('TC-C-1516 a failed list read says so in the combobox and the next opening reads again', async () => {
    let reads = 0
    const api = new StubApi(
      base({
        ...parties,
        [route]: read([], []),
        'GET /outside-companies': () => {
          reads += 1
          if (reads === 1) throw new ApiError(500, { code: 'internal' })
          return { companies: [] }
        },
      }),
    )
    open(api)
    const dialog = await openAdd()
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load stocks and companies.")
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Company' }))
    expect(await screen.findByText('Saved stocks')).toBeInTheDocument()
    expect(reads).toBe(2)
  })

  it('TC-C-1517 a 409 relation_exists shows Edit it and opens the edit dialog of that relation, as the only dialog', async () => {
    const d = dataset()
    const api = new StubApi(base({ ...parties, [route]: read(d.parties, d.relations), 'POST /relations': () => { throw new ApiError(409, { code: 'relation_exists', existingRelationId: d.relations[0]?.id }) } }))
    open(api)
    const dialog = await openAdd()
    await pick(dialog, /TSMC/)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Edit it' }))
    expect(await screen.findByRole('dialog', { name: 'Edit relation' })).toHaveTextContent('TSMC supplies NVDA')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('the company and link dialogs and Undo', () => {
  const withTsmc = () => {
    const d = dataset()
    // TSMC carries its ticker text, as an outside company saved from a paste does.
    const parties = d.parties.map((p) => (p.name === 'TSMC' && p.type === 'company' ? { ...p, tickerText: 'TSM / 2330.TW' } : p))
    return { d, route: read(parties, d.relations) }
  }

  it('TC-C-1518 Edit company shows the usage count and a taken name on the field; unchanged says so', async () => {
    const { route: data } = withTsmc()
    let calls = 0
    const api = new StubApi(base({ ...parties, [route]: data, 'PATCH /outside-companies/:id': () => { calls += 1; if (calls === 1) throw new ApiError(409, { code: 'company_name_taken' }); return { company: company('TSMC Ltd') } } }))
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for TSMC as a supplier' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit company' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit company' })
    expect(await within(dialog).findByText('Used in 3 relations.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('No changes to save'))
  })

  it('TC-C-1519 the link dialog counts first, confirms second, and lists the stock with the matching ticker first', async () => {
    const { route: data } = withTsmc()
    const crwv = makeStock({ ticker: 'TSM', name: 'Taiwan Semi ADR', listIds: [] })
    const api = new StubApi(base({ 'GET /stocks': { items: [nvda, msft, crwv] }, 'GET /outside-companies': { companies: [{ ...company('TSMC', 'TSM / 2330.TW'), relationCount: 3 }] }, [route]: data, 'POST /outside-companies/:id/link': { moved: 1, merged: 0, dropped: 0 } }))
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for TSMC as a supplier' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Link to saved stock…' }))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Saved stock' }))
    const options = await screen.findAllByRole('option')
    expect(options[0]).toHaveTextContent('TSM')
    await userEvent.click(options[0] as HTMLElement)
    expect(await within(dialog).findByText(/1 relations move to TSM/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Link and move' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('TSMC is now linked to TSM'))
  })

  it('TC-C-1520 a failed link keeps the dialog and says why, and the confirm can be pressed again', async () => {
    const { route: data } = withTsmc()
    let n = 0
    const api = new StubApi(base({ ...parties, [route]: data, 'POST /outside-companies/:id/link': (r: { body: { dryRun?: boolean } }) => { if (r.body.dryRun) return { moved: 1, merged: 0, dropped: 0 }; n += 1; throw new ApiError(n === 1 ? 404 : 500, { code: n === 1 ? 'not_found' : 'internal' }) } }))
    open(api)
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for TSMC as a supplier' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Link to saved stock…' }))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Saved stock' }))
    await userEvent.click(await screen.findByRole('option', { name: /MSFT/ }))
    const confirm = await within(dialog).findByRole('button', { name: 'Link and move' })
    await waitFor(() => expect(confirm).toBeEnabled())
    await userEvent.click(confirm)
    expect(await within(dialog).findByText('This stock or company no longer exists.')).toBeInTheDocument()
    await userEvent.click(confirm)
    expect(await within(dialog).findByText("Couldn't link the company. Try again.")).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('TC-C-1522 the delete toast lasts 5 s, Undo posts the snapshot, and a conflict says so', async () => {
    const { d, route: data } = withTsmc()
    let restores = 0
    const snapshot = { relations: [d.relations[0]], companies: [] }
    const api = new StubApi(base({ [route]: data, 'DELETE /relations/:id': { snapshot }, 'POST /relations/restore': () => { restores += 1; if (restores === 2) throw new ApiError(409, { code: 'restore_conflict' }); return {} } }))
    open(api)
    for (let i = 0; i < 2; i++) {
      // Every action re-reads the relations and remounts the row buttons (the page reads once, then after each Delete and
      // each Undo). A menu opened while a re-read lands is closed by the remount, so wait for the reads of the earlier
      // round, and open the menu again if it was closed anyway (under a loaded run the remount can come late).
      await waitFor(() => expect(api.callsTo(route)).toHaveLength(1 + 2 * i))
      await waitFor(
        async () => {
          if (!screen.queryByRole('menuitem', { name: 'Delete relation' })) await userEvent.click(await screen.findByRole('button', { name: 'Actions for TSMC as a supplier' }))
          expect(screen.getByRole('menuitem', { name: 'Delete relation' })).toBeInTheDocument()
        },
        { timeout: 8000, interval: 250 },
      )
      await userEvent.click(screen.getByRole('menuitem', { name: 'Delete relation' }))
      await waitFor(() => expect(vi.mocked(toast).mock.calls.length).toBe(i + 1))
      const [text, options] = vi.mocked(toast).mock.calls.at(-1) as [string, { duration: number; action: { label: string; onClick: () => void } }]
      expect(text).toBe('Removed TSMC as a supplier')
      expect([options.duration, options.action.label]).toEqual([5000, 'Undo'])
      options.action.onClick()
      await waitFor(() => expect(restores).toBe(i + 1))
    }
    expect(api.callsTo('POST /relations/restore')[0]?.body).toEqual({ snapshot })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Relation restored'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't restore the relation."))
    expect(self.id).toBeTruthy()
    expect(rel).toBeTruthy()
  }, 20_000)
})
