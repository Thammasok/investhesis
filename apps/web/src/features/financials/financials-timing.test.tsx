import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { emptyFinancials } from '@/test/financials-fixtures'
import { FinancialsLoaded } from './components/financials-section'
import type { FinancialsRead, FrequencyBlock, Frequency, Statement } from './types'

/** 120 items per statement (12 sections of 9 children), TTM + 10 annual and 20 quarterly periods. */
function dataset(): FinancialsRead {
  const data = emptyFinancials()
  const items = Array.from({ length: 12 }, (_, s) => [
    { key: `section${s}`, label: `Section ${s}`, parent: null, kind: 'money' as const },
    ...Array.from({ length: 9 }, (_, c) => ({ key: `item${s}x${c}`, label: `Item ${s}.${c}`, parent: `section${s}`, kind: 'money' as const })),
  ]).flat()
  const block = (count: number): FrequencyBlock => ({
    periods: Array.from({ length: count + 1 }, (_, i) => ({
      id: `p${count}-${i}`, ttm: i === 0, periodEnd: i === 0 ? null : `20${String(30 - i).padStart(2, '0')}-12-31`, currency: 'USD' as const,
      fiscalLabel: null, sourceNote: null, retrievedAt: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    })),
    values: Object.fromEntries(items.map((item) => [item.key, Array.from({ length: count + 1 }, (_, i) => String((i + 1) * 1000000))])),
    provider: {},
  })
  for (const s of ['income', 'balance', 'cashflow'] as const) data.statements[s] = { items, annual: block(10), quarterly: block(20) }
  return data
}

function Harness({ data }: { data: FinancialsRead }) {
  const [statement, setStatement] = useState<Statement>('income')
  const [frequency, setFrequency] = useState<Frequency>('annual')
  const [expanded, setExpanded] = useState<Record<Statement, ReadonlySet<string>>>({ income: new Set(), balance: new Set(), cashflow: new Set() })
  return (
    <FinancialsLoaded
      data={data}
      statement={statement}
      frequency={frequency}
      expanded={expanded}
      setExpanded={(s, keys) => setExpanded((prev) => ({ ...prev, [s]: keys }))}
      onStatement={setStatement}
      onFrequency={setFrequency}
    />
  )
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number

describe('Financials timing', () => {
  it('TC-C-2691: switch statement, switch frequency and Expand all redraw under 200 ms', async () => {
    const user = userEvent.setup()
    render(<Harness data={dataset()} />)
    const timed = async (action: () => Promise<void>) => {
      const start = performance.now()
      await action()
      return performance.now() - start
    }
    const runs = { statement: [] as number[], frequency: [] as number[], expand: [] as number[] }
    for (let i = 0; i < 5; i += 1) {
      runs.statement.push(await timed(async () => { await user.click(screen.getByRole('button', { name: i % 2 === 0 ? 'Balance sheet' : 'Income statement' })) }))
      runs.frequency.push(await timed(async () => { await user.click(screen.getByRole('button', { name: i % 2 === 0 ? 'Quarterly' : 'Annual' })) }))
      runs.expand.push(await timed(async () => { await user.click(screen.getByRole('button', { name: 'Expand all' })) }))
      expect(within(screen.getByRole('table')).getAllByRole('row').length).toBeGreaterThan(100)
      await user.click(screen.getByRole('button', { name: 'Collapse all' }))
    }
    const figures = { statement: median(runs.statement), frequency: median(runs.frequency), expand: median(runs.expand) }
    console.info('financials timing (median ms, jsdom):', figures)
    for (const ms of Object.values(figures)) expect(ms).toBeLessThan(200)
  })
})
