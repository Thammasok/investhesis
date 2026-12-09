import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useContext, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { Transaction } from '@investhesis/domain'
import { SortHeader } from '@/components/data-table/sort-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { formatShares, formatUnitMoney } from '@/lib/number-format'
import { useTransactions } from '../transactions-context'
import type { TxSortColumn } from '../transactions-sort'
import { useRowText } from '../use-row-text'
import { TransactionsTableContext } from './transactions-table-context'

function useTable() {
  const value = useContext(TransactionsTableContext)
  if (!value) throw new Error('Trade cells render inside TransactionsTable')
  return value
}

/** A sortable header (Date, Type, Shares, Price, Value); the cell's `aria-sort` is set by the table. */
export function Head({ column }: { column: TxSortColumn }) {
  const { t } = useTranslation('shares')
  const { sort, onSort } = useTable()
  const label = t(`columns.${column}`)
  return <SortHeader label={label} name={t('section.sortBy', { column: label })} active={sort.column === column} direction={sort.direction} onSort={() => onSort(column)} />
}

export function PlainHead({ column }: { column: 'portfolio' | 'fee' | 'note' }) {
  const { t } = useTranslation('shares')
  return <span className="px-2">{t(`columns.${column}`)}</span>
}

export function ActionsHead() {
  const { t } = useTranslation('shares')
  return <span className="sr-only">{t('columns.actions')}</span>
}

export function TypeBadge({ type }: { type: Transaction['type'] }) {
  const { t } = useTranslation('shares')
  const Icon = type === 'sell' ? ArrowUpIcon : ArrowDownIcon
  return (
    // Pale chips with dark text: buy emerald, sell red.
    <Badge className={type === 'buy' ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'}>
      <Icon className="size-3" aria-hidden="true" />
      {t(`types.${type}`)}
    </Badge>
  )
}

function Opening() {
  const { t } = useTranslation('shares')
  return (
    <Badge variant="outline" className="border-muted-foreground">
      {t('section.openingBalance')}
    </Badge>
  )
}

export function DateCell({ entry }: { entry: Transaction }) {
  return <>{useRowText().when(entry)}</>
}

export function TypeCell({ entry }: { entry: Transaction }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <TypeBadge type={entry.type} />
      {entry.openingBalance ? <Opening /> : null}
    </span>
  )
}

export function PortfolioCell({ entry }: { entry: Transaction }) {
  return <>{useTable().names.get(entry.portfolioId) ?? '—'}</>
}

export const SharesCell = ({ entry }: { entry: Transaction }) => <>{formatShares(entry.shares)}</>
export const PriceCell = ({ entry }: { entry: Transaction }) => <>{formatUnitMoney(entry.price, entry.currency)}</>
export const FeeCell = ({ entry }: { entry: Transaction }) => <>{entry.fee ? formatUnitMoney(entry.fee, entry.currency) : '—'}</>
export const ValueCell = ({ entry }: { entry: Transaction }) => <>{useRowText().value(entry)}</>
export const NoteCell = ({ entry }: { entry: Transaction }) => <>{entry.note ?? '—'}</>

/** The row menu: Edit and Delete… open the panel's dialogs. */
export function RowMenu({ entry }: { entry: Transaction }) {
  const { t, day } = useRowText()
  const { onEdit, onDelete } = useTransactions()
  const { neighbourOf } = useTable()
  // A dialog opened from an item puts focus back on the trigger when the menu closes; the panel decides instead.
  const chose = useRef(false)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          data-transaction-menu={entry.id}
          aria-label={t('section.menuLabel', { type: t(`types.${entry.type}`), date: day(entry) })}
        >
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
            onEdit(entry)
          }}
        >
          <PencilIcon aria-hidden="true" />
          {t('section.edit')}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            chose.current = true
            onDelete(entry, neighbourOf(entry.id))
          }}
        >
          <Trash2Icon aria-hidden="true" />
          {t('section.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
