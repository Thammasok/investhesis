import { ChevronRightIcon } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { formatMoney } from '@/lib/number-format'
import type { RingDatum } from '../components/ring/portfolio-ring'
import { RingView } from '../components/ring/ring-view'
import { swatch } from '../components/ring/swatch'
import { VALUE_SCALE } from '../portfolio-ring-model'
import { foldSlices } from './fold-slices'

/** One part of a split: a table row, and a ring slice when it has a value and a share. */
export type SplitRow = {
  key: string
  name: string
  /** Makes the name a link (By portfolio). */
  href?: string
  /** THB at `VALUE_SCALE`, or `null` when the part is not counted. */
  value: bigint | null
  /** One decimal, or `null`. */
  share: string | null
  /** The cells between the name and the share, already worded. */
  cells: string[]
}

type Props = {
  title: string
  caption: string
  /** The header of each column: the name, the middle cells, then the share. */
  headers: string[]
  rows: readonly SplitRow[]
  /** Centre figure when no slice is active. */
  total: bigint
  emptyText: string
  /** True when there is nothing to split (total zero and nothing left out): no table, only the empty text. */
  isEmpty: boolean
}

const RING_PARTS = 8
const percent = (share: string | null) => (share === null ? '—' : `${share} %`)

/**
 * A ring beside a table of the same figures (portfolio-overview FR-004, FR-005, FR-011). The ring is the Weights ring
 * (`RingView`, one lazy chunk); the table is the shadcn `Table`, which is the legend and the keyboard path.
 */
export function SplitCard({ title, caption, headers, rows, total, emptyText, isEmpty }: Props) {
  const { t } = useTranslation('portfolios')
  const otherId = useId()
  const reducedMotion = useReducedMotion()
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [otherOpen, setOtherOpen] = useState(false)

  const slices = useMemo(
    () =>
      foldSlices(
        rows.flatMap((r) => (r.value !== null && r.value > 0n && r.share !== null ? [{ key: r.key, value: r.value, weight: r.share, member: r }] : [])),
        RING_PARTS,
      ),
    [rows],
  )
  const sliceOf = (key: string) => slices.find((s) => s.key === key || s.members.some((m) => m.key === key))
  const slice = (key: string) => sliceOf(key)?.key ?? null
  const cost = (value: bigint) => formatMoney(value, VALUE_SCALE, 'THB')
  const label = (s: (typeof slices)[number]) => (s.member?.name ?? t('ring.otherShort'))
  const data: RingDatum[] = slices.map((s) => ({
    key: s.key,
    angle: Number(s.value),
    fill: swatch(s),
    title: s.member?.name ?? t('overview.other', { count: s.members.length }),
    weight: s.weight,
    cost: cost(s.value),
  }))
  const active = slices.find((s) => s.key === activeKey) ?? null
  const other = slices.find((s) => s.member === null) ?? null
  const activeProps = (key: string) => ({
    'data-active': activeKey !== null && activeKey === slice(key),
    onMouseEnter: () => setActiveKey(slice(key)),
    onMouseLeave: () => setActiveKey(null),
    onFocus: () => setActiveKey(slice(key)),
    onBlur: () => setActiveKey(null),
  })

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h3>{title}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="@container flex flex-col gap-4">
        {isEmpty ? (
          <p className="py-8 text-center text-sm font-medium">{emptyText}</p>
        ) : (
          <div className="flex w-full flex-col items-center gap-6 @xl:flex-row @xl:items-start">
            {slices.length === 0 ? (
              <p className="w-full py-8 text-center text-sm font-medium @xl:w-56 @xl:shrink-0">{emptyText}</p>
            ) : (
              <figure className="relative size-48 shrink-0 sm:size-56">
                <figcaption className="sr-only">{title}</figcaption>
                {/* The ring only repeats the table: it is a picture, `aria-hidden` inside the figure (the figcaption is the title). */}
                <RingView data={data} activeKey={activeKey} onActiveChange={setActiveKey} reducedMotion={reducedMotion} />
                <div className="pointer-events-none absolute inset-0 grid place-content-center text-center" data-testid="ring-centre">
                  {active ? (
                    <>
                      <span className="font-heading text-lg font-semibold">{label(active)}</span>
                      <span className="text-sm tabular-nums">{active.weight} %</span>
                      <span className="text-xs tabular-nums text-muted-foreground">{cost(active.value)}</span>
                    </>
                  ) : (
                    <span className="font-heading text-lg font-semibold tabular-nums">{cost(total)}</span>
                  )}
                </div>
                <p className="sr-only" aria-live="polite" data-testid="ring-live">
                  {active ? t('ring.announce', { ticker: label(active), weight: active.weight, cost: cost(active.value) }) : ''}
                </p>
              </figure>
            )}
            <div className="min-w-0 w-full flex-1 space-y-2">
              {/* The shadcn Table's own box scrolls but cannot take a tab stop, and By currency has no link to carry one: this box
                  scrolls instead (the table's own box shows its overflow) and is a named, focusable region (axe scrollable-region-focusable). */}
              <div tabIndex={0} role="region" aria-label={caption} className="overflow-x-auto rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_[data-slot=table-container]]:overflow-visible">
              <Table>
                <TableCaption className="sr-only">{caption}</TableCaption>
                <TableHeader>
                  <TableRow>
                    {headers.map((h, i) => (
                      <TableHead key={h} className={i === 0 ? undefined : 'text-end'}>
                        {h}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => {
                    const s = sliceOf(r.key)
                    return (
                      <TableRow key={r.key} {...activeProps(r.key)} className="data-[active=true]:bg-muted">
                        <TableCell className="font-medium">
                          <span className="flex items-center gap-2">
                            <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ background: s === undefined ? 'transparent' : swatch(s) }} />
                            {r.href === undefined ? (
                              r.name
                            ) : (
                              <Link to={r.href} className="wrap-anywhere underline-offset-4 hover:underline">
                                {r.name}
                              </Link>
                            )}
                          </span>
                        </TableCell>
                        {r.cells.map((c, i) => (
                          <TableCell key={headers[i + 1]} className="text-end tabular-nums whitespace-nowrap">
                            {c}
                          </TableCell>
                        ))}
                        <TableCell className="text-end tabular-nums whitespace-nowrap">{percent(r.share)}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              </div>
              {other === null ? null : (
                <Collapsible open={otherOpen} onOpenChange={setOtherOpen}>
                  <CollapsibleTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-controls={otherId}
                      className="h-auto w-full justify-start gap-2 px-2 py-1.5 font-normal data-[active=true]:bg-muted"
                      data-active={activeKey === other.key}
                      onMouseEnter={() => setActiveKey(other.key)}
                      onMouseLeave={() => setActiveKey(null)}
                      onFocus={() => setActiveKey(other.key)}
                      onBlur={() => setActiveKey(null)}
                    >
                      <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 transition-transform data-[state=open]:rotate-90 motion-reduce:transition-none" data-state={otherOpen ? 'open' : 'closed'} />
                      <span aria-hidden="true" className="size-3 shrink-0 rounded-sm bg-muted-foreground" />
                      <span className="font-medium">{t('overview.other', { count: other.members.length })}</span>
                      <span className="ms-auto whitespace-nowrap tabular-nums">{other.weight} %</span>
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent id={otherId}>
                    <ul className="ms-7 max-h-48 space-y-0.5 overflow-auto text-sm">
                      {other.members.map((m) => (
                        <li key={m.key} className="flex items-center gap-2 px-2 py-1">
                          {m.href === undefined ? <span>{m.name}</span> : <Link to={m.href} className="underline-offset-4 hover:underline">{m.name}</Link>}
                          <span className="ms-auto whitespace-nowrap tabular-nums">{percent(m.share)}</span>
                        </li>
                      ))}
                    </ul>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
