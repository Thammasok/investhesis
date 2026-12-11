import { Pie, PieChart, Sector, type PieSectorShapeProps } from 'recharts'
import { ChartContainer, ChartTooltip, type ChartConfig } from '@/components/ui/chart'

/** One slice as the ring draws it. The texts are already worded; `angle` is only geometry (the one `Number`, NFR-001). */
export type RingDatum = { key: string; angle: number; fill: string; title: string; weight: string; cost: string }

export type PortfolioRingProps = {
  data: readonly RingDatum[]
  activeKey: string | null
  onActiveChange: (key: string | null) => void
  reducedMotion: boolean
}

// The colours come straight from each datum (`var(--chart-N)`), so no per-series config is needed.
const CONFIG = {} satisfies ChartConfig
const RAISE = 6
// Radius of the rounded slice ends, in px (owner request 2026-12-11).
const RING_CORNER_RADIUS = 6

function RingTooltip({ active, datum }: { active?: boolean | undefined; datum: RingDatum | undefined }) {
  if (!active || !datum) return null
  return (
    <div className="grid gap-0.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium">{datum.title}</div>
      <div className="tabular-nums text-muted-foreground">
        {datum.weight} % · {datum.cost}
      </div>
    </div>
  )
}

/** The weights ring (portfolios v1.2 ADR-004): the only importer of Recharts besides the shadcn chart. */
export default function PortfolioRing({ data, activeKey, onActiveChange, reducedMotion }: PortfolioRingProps) {
  return (
    <ChartContainer config={CONFIG} className="aspect-square size-full" aria-hidden="true">
      <PieChart accessibilityLayer={false}>
        <ChartTooltip
          content={(props) => <RingTooltip active={props.active} datum={(props.payload?.[0] as { payload?: RingDatum } | undefined)?.payload} />}
        />
        <Pie
          data={[...data]}
          dataKey="angle"
          nameKey="key"
          innerRadius="62%"
          outerRadius="90%"
          startAngle={90}
          endAngle={-270}
          paddingAngle={1}
          // Rounded slice ends; Recharts shrinks the rounding on a slice too thin to hold it.
          cornerRadius={RING_CORNER_RADIUS}
          stroke="var(--card)"
          strokeWidth={2}
          // The ring is a picture: the legend holds the tab stops (the Pie's own root defaults to a tab stop).
          rootTabIndex={-1}
          isAnimationActive={reducedMotion ? false : 'auto'}
          onMouseEnter={(_, index) => onActiveChange(data[index]?.key ?? null)}
          onMouseLeave={() => onActiveChange(null)}
          shape={(props: PieSectorShapeProps) => {
            const datum = data[props.index]
            return <Sector {...props} fill={datum?.fill} outerRadius={props.outerRadius + (datum !== undefined && datum.key === activeKey ? RAISE : 0)} />
          }}
        />
      </PieChart>
    </ChartContainer>
  )
}
