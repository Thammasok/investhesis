import { CircleAlertIcon, CopyIcon, PlusIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { serverMessageText } from '@/i18n/messages'
import { cn } from '@/lib/utils'
import type { PreviewRow, PreviewStatus } from '../types'

type Filter = 'all' | PreviewStatus

const FILTERS: Filter[] = ['all', 'new', 'duplicate', 'error']

/**
 * Status by icon and text, never colour alone. The error badge keeps `text-foreground` with a
 * destructive icon: the tinted destructive text measures below AA in the light theme.
 */
export function StatusBadge({ status }: { status: PreviewStatus }) {
  const { t } = useTranslation('imports')
  if (status === 'new')
    return (
      <Badge variant="secondary">
        <PlusIcon aria-hidden="true" />
        {t('table.status.new')}
      </Badge>
    )
  if (status === 'duplicate')
    return (
      <Badge variant="outline">
        <CopyIcon aria-hidden="true" />
        {t('table.status.duplicate')}
      </Badge>
    )
  return (
    <Badge variant="destructive" className="text-foreground">
      <CircleAlertIcon aria-hidden="true" className="text-destructive" />
      {t('table.status.error')}
    </Badge>
  )
}

function Details({ row }: { row: PreviewRow }) {
  const { t } = useTranslation('imports')
  if (row.status === 'duplicate') return <span>{t('table.alreadySaved')}</span>
  const warnings = row.warnings ?? []
  if (row.errors.length === 0 && warnings.length === 0) return null
  return (
    <ul className="space-y-0.5">
      {warnings.map((w) => (
        <li key={w} className="break-words">
          {t('table.warning', { message: serverMessageText(w, t) })}
        </li>
      ))}
      {row.errors.map((e) => (
        <li key={`${e.path}:${e.message}`} className="break-words">
          {t('table.problem', { path: e.path, message: serverMessageText(e.message, t) })}
        </li>
      ))}
    </ul>
  )
}

/** The status filter and the scrollable table; below `md` market, name and details sit under the ticker. */
export function PreviewTable({ fileName, rows }: { fileName: string; rows: readonly PreviewRow[] }) {
  const { t } = useTranslation('imports')
  const [filter, setFilter] = useState<Filter>('all')
  const shown = filter === 'all' ? rows : rows.filter((r) => r.status === filter)

  // Whether the rows overflow the box, re-checked when the rows or the box change size.
  const scroller = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const el = scroller.current
    if (!el) return setScrolls(false)
    const measure = () => setScrolls(el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [shown.length, filter])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span aria-hidden="true" className="text-sm font-medium">
          {t('table.show')}
        </span>
        <RadioGroup
          aria-label={t('table.showLabel')}
          value={filter}
          onValueChange={(value) => setFilter(value as Filter)}
          className="flex w-auto flex-wrap gap-4"
        >
          {FILTERS.map((value) => (
            <div key={value} className="flex items-center gap-2">
              <RadioGroupItem id={`import-filter-${value}`} value={value} />
              <Label htmlFor={`import-filter-${value}`} className="font-normal">
                {t(`table.filters.${value}`)}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm">{filter === 'all' ? '' : t(`table.empty.${filter}`)}</p>
      ) : (
        <div
          ref={scroller}
          // A region that scrolls must be reachable and scrollable from the keyboard; one that does not is no tab stop.
          {...(scrolls ? { tabIndex: 0, role: 'region', 'aria-label': t('table.region') } : {})}
          className="max-h-[28rem] overflow-auto rounded-lg border focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <table className="w-full caption-bottom text-sm">
            <caption className="sr-only">{t('table.caption', { fileName, shown: t(`table.shown.${filter}`) })}</caption>
            <TableHeader className="sticky top-0 z-10 bg-background">
              <TableRow>
                <TableHead className="bg-background text-right">{t('table.columns.row')}</TableHead>
                <TableHead className="bg-background">{t('table.columns.ticker')}</TableHead>
                <TableHead className="hidden bg-background md:table-cell">{t('table.columns.market')}</TableHead>
                <TableHead className="hidden bg-background md:table-cell">{t('table.columns.name')}</TableHead>
                <TableHead className="bg-background">{t('table.columns.status')}</TableHead>
                <TableHead className="hidden bg-background md:table-cell">{t('table.columns.details')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((row) => (
                <TableRow key={row.rowNumber} className={cn('align-top', row.status === 'error' && 'bg-destructive/5')}>
                  <TableCell className="text-right tabular-nums">{row.rowNumber}</TableCell>
                  <TableCell className="font-medium">
                    {row.ticker}
                    <div className="space-y-0.5 text-sm font-normal md:hidden">
                      <div className="break-words">{`${row.market} · ${row.name}`}</div>
                      <Details row={row} />
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{row.market}</TableCell>
                  <TableCell className="hidden max-w-64 whitespace-normal break-words md:table-cell">{row.name}</TableCell>
                  <TableCell>
                    <StatusBadge status={row.status} />
                  </TableCell>
                  <TableCell className="hidden max-w-80 whitespace-normal md:table-cell">
                    <Details row={row} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </table>
        </div>
      )}
    </div>
  )
}
