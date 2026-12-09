import { CircleAlertIcon, CopyIcon, PlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { serverMessageText } from '@/i18n/messages'
import type { PreviewRow, PreviewStatus } from '../types'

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

export function Details({ row }: { row: PreviewRow }) {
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

export function HeadText({ column }: { column: 'row' | 'ticker' | 'market' | 'name' | 'status' | 'details' }) {
  const { t } = useTranslation('imports')
  return <>{t(`table.columns.${column}`)}</>
}

/** The ticker and, below `md`, the market, name and details under it (those columns are hidden there). */
export function TickerCell({ row }: { row: PreviewRow }) {
  return (
    <>
      {row.ticker}
      <div className="space-y-0.5 text-sm font-normal md:hidden">
        <div className="break-words">{`${row.market} · ${row.name}`}</div>
        <Details row={row} />
      </div>
    </>
  )
}
