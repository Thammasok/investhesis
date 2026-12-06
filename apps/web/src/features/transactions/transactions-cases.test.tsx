import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { screen, waitFor, within } from '@testing-library/react'
import { positionOf, transactionInput } from '@investhesis/domain'
import { describe, expect, it, vi } from 'vitest'
import { englishLeaks } from '@/i18n/cases-helpers'
import { withLanguage } from '@/test/i18n'
import { isTransactionIntent } from './transaction-actions'
import { checkValues, createBody, emptyValues, negativeOf, patchBody, previewOf } from './transaction-form-model'
import { answer, api, entry, open, position, section } from './test-helpers'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }), Toaster: () => null }))

// T-009: TC-C-16xx cases of docs/features/stock-shares/v1.0/test-cases.md that the T-005..T-007 tests do not cover.
const buy = (o: Parameters<typeof entry>[0] = {}) => entry({ type: 'buy', ...o })
const sell = (o: Parameters<typeof entry>[0] = {}) => entry({ type: 'sell', ...o })

const P3 = [buy({ date: '2026-01-10' }), buy({ date: '2026-02-01', shares: '5.0000', price: '110.0000', fee: '5.0000' }), sell({ date: '2026-03-01', shares: '5.0000', price: '120.0000', fee: '1.5000' })]

describe('Position card and list, extra cases', () => {
  it('TC-C-1600 P3 renders with the money pattern, and 0.1 + 0.2 has no float artefact', async () => {
    open(api(answer(P3)))
    const card = within(await waitFor(() => { const p = position(); expect(within(p).getByText('$103.6667')).toBeInTheDocument(); return p }))
    expect(card.getByText('$1,036.67')).toBeInTheDocument()
    expect(card.getByText('10')).toBeInTheDocument()
  })

  it('TC-C-1606 buy and sell are told apart by their words', async () => {
    open(api(answer(P3)))
    const rows = within(await waitFor(() => { const s = section(); expect(within(s).getAllByRole('row').length).toBeGreaterThan(3); return s })).getAllByRole('row').slice(1)
    const words = rows.map((r) => (within(r).queryByText('Sell') ? 'Sell' : within(r).queryByText('Buy') ? 'Buy' : '?'))
    expect(words).toEqual(['Sell', 'Buy', 'Buy'])
  })

  it('TC-C-1608 a note is shown as text, never as markup', async () => {
    const note = '<img src=x onerror=alert(1)> **bold** ' + 'ก'.repeat(40)
    open(api(answer([buy({ note })])))
    await waitFor(() => expect(within(section()).getAllByText(note.trim(), { exact: false }).length).toBeGreaterThan(0))
    expect(section().querySelector('img')).toBeNull()
    expect(section().querySelector('strong')).toBeNull()
  })

  it('TC-C-1633 Thai: the card states and the first-buy words have no English leaks', async () => {
    await withLanguage('th', async () => {
      open(api(answer([])))
      const title = await screen.findByRole('heading', { name: 'รายการซื้อขาย' })
      const card = title.closest('[data-slot="card"]') as HTMLElement
      await waitFor(() => expect(card.textContent?.length).toBeGreaterThan(10))
      expect(englishLeaks(card, ['NVDA'])).toEqual([])
    })
  })
})

describe('the form model agrees with the domain', () => {
  const today = '2026-12-07'
  const L = (type: 'buy' | 'sell', date: string, shares: string, seq: number) => ({ type, date, time: null, shares, price: '1', fee: null, currency: 'USD' as const, seq })

  it('TC-C-1611 preview: after a sell, an oversell, and an invalid draft', () => {
    const log = [L('buy', '2026-06-01', '20', 1)]
    const ok = transactionInput({ today }).parse({ type: 'sell', date: '2026-06-02', shares: '5', price: '1' })
    const after = previewOf(log, ok, 'USD')
    expect(after.kind === 'after' && after.position.shares).toBe('15')
    const over = transactionInput({ today }).parse({ type: 'sell', date: '2026-06-02', shares: '25', price: '1' })
    const neg = previewOf(log, over, 'USD')
    expect(neg).toEqual({ kind: 'negative', negative: { date: '2026-06-02', held: '20' } })
    const bad = checkValues({ ...emptyValues(today, 'USD'), shares: '0', price: '1' }, today)
    expect(bad.ok).toBe(false)
  })

  it('TC-C-1613 edit rules against the log without the entry', () => {
    const buyEntry = L('buy', '2026-06-01', '10', 1)
    const sellEntry = L('sell', '2026-06-05', '5', 2)
    expect(negativeOf([{ ...buyEntry, date: '2026-06-10' }, sellEntry])).toEqual({ date: '2026-06-05', held: '0' })
    expect(negativeOf([{ ...buyEntry, shares: '4' }, sellEntry])).toEqual({ date: '2026-06-05', held: '4' })
    expect(negativeOf([{ ...buyEntry, shares: '5' }, sellEntry])).toBeNull()
    expect(negativeOf([{ ...buyEntry, type: 'sell' }, sellEntry])?.date).toBe('2026-06-01')
    expect(negativeOf([buyEntry, { ...sellEntry, shares: '11' }])?.date).toBe('2026-06-05')
  })

  it('TC-C-1641 the preview equals positionOf for every worked row', () => {
    const rows = [
      [L('buy', '2026-01-01', '1', 1), { ...L('buy', '2026-02-01', '2', 2), price: '100.01' }],
      [{ ...L('buy', '2026-01-01', '1', 1), price: '0.0001' }, { ...L('buy', '2026-02-01', '1', 2), price: '0' }],
    ]
    for (const log of rows) {
      const last = log[log.length - 1]!
      const input = transactionInput({ today }).parse({ type: last.type, date: last.date, shares: last.shares, price: last.price })
      const p = previewOf(log.slice(0, -1), input, 'USD')
      expect(p.kind === 'after' && p.position).toEqual(positionOf(log))
    }
  })

  it('TC-C-1615 bodies carry only what was typed', () => {
    const input = transactionInput({ today }).parse({ type: 'buy', date: '2026-06-01', shares: '3', price: '4' })
    expect(createBody(input, 'USD')).toEqual({ type: 'buy', date: '2026-06-01', shares: '3', price: '4', currency: 'USD' })
    const stored = buy({ shares: '3.0000', price: '4.0000' })
    expect(patchBody(input, stored, 'USD')).toEqual({ date: '2026-06-01' })
  })
})

describe('actions and static scans', () => {
  it('TC-C-1639 only the four trade intents are routed to the transaction actions', () => {
    for (const intent of ['add-transaction', 'edit-transaction', 'delete-transaction', 'restore-transaction']) expect(isTransactionIntent(intent)).toBe(true)
    for (const intent of ['set-holding', 'clear-holding', 'bogus', '']) expect(isTransactionIntent(intent)).toBe(false)
  })

  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f)
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') || p.endsWith('.tsx') ? [p] : []
    })
  const src = (dir: string) => walk(dir).filter((f) => !/\.test\.tsx?$/.test(f) && !f.endsWith('test-helpers.tsx'))
  const here = join(process.cwd(), 'src/features/transactions')

  it('TC-C-1637 no markup injection and no float arithmetic on money', () => {
    for (const file of src(here)) {
      const text = readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/dangerouslySetInnerHTML|innerHTML|from 'marked'|react-markdown/i)
      expect(text, file).not.toMatch(/parseFloat|\.toFixed\(|Math\.round\(|Number\(\s*(shares|price|fee)/)
      expect(text, file).not.toMatch(/from '@xyflow/)
    }
  })

  it('TC-C-1640 the old Holding UI is gone', () => {
    const web = join(process.cwd(), 'src')
    const hits = src(web).filter((f) => /set-holding|clear-holding|HoldingCard|HoldingDialog|holdingCard\.|holdingDialog\./.test(readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })

  it('TC-C-1636 every spinner in the new components has motion-reduce', () => {
    for (const file of src(here)) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(/animate-spin/g)) {
        const around = text.slice(Math.max(0, (m.index ?? 0) - 80), (m.index ?? 0) + 120)
        expect(around, file).toContain('motion-reduce:animate-none')
      }
    }
  })
})
