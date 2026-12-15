import { EllipsisIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { amountText, moneyText, signedText, typedDecimal } from '../cash-model'
import type { CashLogRow, CashRow } from '../cash-types'
import { useCashTable } from './cash-table-context'
import { useDay } from './use-day'

export function Head({ column }: { column: 'date' | 'kind' | 'details' | 'thb' | 'usd' | 'balanceThb' | 'balanceUsd' }) {
  const { t } = useTranslation('cash')
  return <span className="px-2">{t(`columns.${column}`)}</span>
}

export function ActionsHead() {
  const { t } = useTranslation('cash')
  return <span className="sr-only">{t('columns.actions')}</span>
}

export const DateCell = ({ row }: { row: CashLogRow }) => <>{useDay()(row.date)}</>

export function KindCell({ row }: { row: CashLogRow }) {
  const { t } = useTranslation('cash')
  return (
    <Badge variant="outline" className={row.kind === 'opening' ? 'italic' : undefined}>
      {t(`kind.${row.kind}`)}
    </Badge>
  )
}

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-muted-foreground">{children}</span>

export function DetailsCell({ row }: { row: CashLogRow }) {
  const { t } = useTranslation('cash')
  if (row.source === 'trade') {
    if (row.stock === null) return <>—</>
    // A trade is edited on the stock page: the link is the whole row's action, so the row has no menu.
    return (
      <span className="flex flex-wrap items-baseline gap-x-2">
        <Link to={`/stocks/${row.stock.id}?tab=transactions#transactions`} className="font-medium underline-offset-4 hover:underline">
          {row.stock.ticker}
          <span className="sr-only"> · {t('table.tradeLink')}</span>
        </Link>
        <Muted>{row.stock.name}</Muted>
      </span>
    )
  }
  if (row.kind === 'conversion') {
    return (
      <>
        {t('table.rate', { paid: moneyText(row.amount, row.currency), rate: typedDecimal(row.rate ?? '') })}
        {row.note ? <> · <Muted>{row.note}</Muted></> : null}
      </>
    )
  }
  if (row.kind === 'dividend') {
    return (
      <>
        <span className="font-medium">{row.stock?.ticker ?? t('dialog.deletedStock')}</span>
        {row.note ? <> · <Muted>{row.note}</Muted></> : null}
      </>
    )
  }
  return row.note ? <>{row.note}</> : <>—</>
}

/** An amount column: signed, with `+` or U+2212, so in or out never depends on colour; a dash when the row does not touch it. */
export function EffectCell({ value }: { value: string | null }) {
  const { t } = useTranslation('cash')
  const text = signedText(value)
  if (text === null)
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t('table.noEffect')}</span>
      </span>
    )
  return <>{text}</>
}

export const BalanceCell = ({ value }: { value: string }) => <>{amountText(value)}</>

/** The row menu of a cash entry: Edit and Delete… open the tab's dialogs. A trade row has none. */
export function RowMenu({ row }: { row: CashRow }) {
  const { t } = useTranslation('cash')
  const day = useDay()
  const { onEdit, onDelete, neighbourOf } = useCashTable()
  // A dialog opened from an item puts focus back on the trigger when the menu closes; the tab decides instead.
  const chose = useRef(false)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" data-cash-menu={row.id} aria-label={t('menu.label', { kind: t(`kindName.${row.kind}`), date: day(row.date) })}>
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (chose.current) event.preventDefault()
          chose.current = false
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            chose.current = true
            onEdit(row)
          }}
        >
          <PencilIcon aria-hidden="true" />
          {t('menu.edit')}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            chose.current = true
            onDelete(row, neighbourOf(row.id))
          }}
        >
          <Trash2Icon aria-hidden="true" />
          {t('menu.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
