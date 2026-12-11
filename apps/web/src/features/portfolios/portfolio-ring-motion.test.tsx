import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mediaAt } from '@/test/media'

const pie = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }))
vi.mock('recharts', () => ({
  PieChart: ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>,
  Pie: (props: Record<string, unknown>) => {
    pie.props.push(props)
    return null
  },
  Sector: () => null,
  Tooltip: () => null,
  ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Legend: () => null,
}))

import PortfolioRing from './components/ring/portfolio-ring'

const DATA = [{ key: 'a', angle: 1, fill: 'var(--chart-1)', title: 'A', weight: '100.0', cost: '฿1.00' }]
const reduce = (matches: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ ...mediaAt(1024)(q), matches: /prefers-reduced-motion/.test(q) ? matches : mediaAt(1024)(q).matches }))

describe('ring motion (portfolios v1.2 FR-014 motion, NFR-004)', () => {
  it('TC-U-2239 reduced motion turns the animation off, otherwise it is automatic', () => {
    reduce(true)
    render(<PortfolioRing data={DATA} activeKey={null} onActiveChange={() => {}} reducedMotion />)
    expect(pie.props.at(-1)?.['isAnimationActive']).toBe(false)
    render(<PortfolioRing data={DATA} activeKey={null} onActiveChange={() => {}} reducedMotion={false} />)
    expect(pie.props.at(-1)?.['isAnimationActive']).toBe('auto')
    expect(pie.props.at(-1)).toMatchObject({ innerRadius: '62%', startAngle: 90, endAngle: -270, paddingAngle: 1, cornerRadius: 6, stroke: 'var(--card)' })
  })
})
