import { Pie, PieChart } from 'recharts'
import { ChartContainer, type ChartConfig } from '@/components/ui/chart'

export type RingDatum = { key: string; value: number; colorIndex: number }

const config = {} satisfies ChartConfig

/** The weights ring. A placeholder until the ring card (T-004) draws the real slices; the only importer of Recharts. */
export default function PortfolioRing({ data }: { data: readonly RingDatum[] }) {
  return (
    <ChartContainer config={config} className="mx-auto aspect-square max-h-64">
      <PieChart accessibilityLayer={false}>
        <Pie data={[...data]} dataKey="value" nameKey="key" innerRadius="62%" startAngle={90} endAngle={-270} paddingAngle={1} stroke="var(--card)" isAnimationActive={false} />
      </PieChart>
    </ChartContainer>
  )
}
