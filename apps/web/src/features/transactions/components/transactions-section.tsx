import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon, Loader2Icon, PencilIcon, PlusIcon, Trash2Icon, TriangleAlertIcon } from 'lucide-react'
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useRevalidator } from 'react-router'
import { MAX_TRANSACTIONS_PER_STOCK, parseDecimal, type Transaction } from '@investhesis/domain'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'
import { formatMoney, formatShares, formatUnitMoney } from '@/lib/number-format'
import { useTransactions } from '../transactions-context'


function useRowText() {
  const { t, i18n } = useTranslation('shares')
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const when = (e: Transaction) => (e.time ? t('dateTime', { date: formatDay(e.date, lng), time: e.time }) : formatDay(e.date, lng))
  const value = (e: Transaction) => {
    const shares = parseDecimal(e.shares, 4)
    const price = parseDecimal(e.price, 4)
    return shares === null || price === null ? '—' : formatMoney(shares * price, 8, e.currency)
  }
  return { t, when, value, day: (e: Transaction) => formatDay(e.date, lng) }
}

function TypeBadge({ type }: { type: Transaction['type'] }) {
  const { t } = useTranslation('shares')
  const Icon = type === 'sell' ? ArrowUpIcon : ArrowDownIcon
  return (
    // Buy is a pale emerald chip with dark text; sell a solid red with white text (tinted red text fails 4.5:1 in light mode).
    <Badge className={type === 'buy' ? 'bg-emerald-100 text-emerald-900' : 'bg-red-700 text-white'}>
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

/** The row menu: Edit and Delete… open the panel's dialogs. */
function RowMenu({ entry }: { entry: Transaction }) {
  const { t, day } = useRowText()
  const { onEdit, onDelete } = useTransactions()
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
            onDelete(entry)
          }}
        >
          <Trash2Icon aria-hidden="true" />
          {t('section.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Rows({ entries, ticker }: { entries: readonly Transaction[]; ticker: string }) {
  const { t, when, value, day } = useRowText()
  return (
    <>
      {/* Below sm: stacked rows. */}
      <ul className="sm:hidden">
        {entries.map((e) => (
          <li
            key={e.id}
            aria-label={t('section.rowLabel', { type: t(`types.${e.type}`), shares: formatShares(e.shares) ?? e.shares, price: formatUnitMoney(e.price, e.currency) ?? e.price, date: day(e) })}
            className="flex flex-col gap-1 border-b py-3 last:border-b-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex flex-wrap items-center gap-2">
                <TypeBadge type={e.type} />
                {e.openingBalance ? <Opening /> : null}
                <span className="text-sm whitespace-nowrap">{when(e)}</span>
              </span>
              <RowMenu entry={e} />
            </div>
            <p className="text-sm tabular-nums wrap-anywhere">
              {formatShares(e.shares)} × {formatUnitMoney(e.price, e.currency)} = {value(e)}
            </p>
            {e.fee ? <p className="text-sm text-muted-foreground tabular-nums">{t('columns.fee')} {formatUnitMoney(e.fee, e.currency)}</p> : null}
            {e.note ? <p className="text-sm whitespace-pre-wrap wrap-anywhere">{e.note}</p> : null}
          </li>
        ))}
      </ul>
      {/* From sm: a table, scrolling inside the card so the page never scrolls sideways. */}
      <div className="hidden overflow-x-auto sm:block">
        <Table>
          <TableCaption className="sr-only">{t('section.caption', { ticker })}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('columns.date')}</TableHead>
              <TableHead scope="col">{t('columns.type')}</TableHead>
              <TableHead scope="col" className="text-right">{t('columns.shares')}</TableHead>
              <TableHead scope="col" className="text-right">{t('columns.price')}</TableHead>
              <TableHead scope="col" className="text-right">{t('columns.fee')}</TableHead>
              <TableHead scope="col" className="text-right">{t('columns.value')}</TableHead>
              <TableHead scope="col">{t('columns.note')}</TableHead>
              <TableHead scope="col"><span className="sr-only">{t('columns.actions')}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="whitespace-nowrap">{when(e)}</TableCell>
                <TableCell>
                  <span className="flex flex-wrap items-center gap-1">
                    <TypeBadge type={e.type} />
                    {e.openingBalance ? <Opening /> : null}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatShares(e.shares)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatUnitMoney(e.price, e.currency)}</TableCell>
                <TableCell className="text-right tabular-nums">{e.fee ? formatUnitMoney(e.fee, e.currency) : '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{value(e)}</TableCell>
                <TableCell className="max-w-64 whitespace-pre-wrap wrap-anywhere">{e.note ?? '—'}</TableCell>
                <TableCell>
                  <RowMenu entry={e} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

/** The Transactions card: the log newest first, an empty state, and a note at the limit. */
export function TransactionsSection() {
  const { t } = useTranslation(['shares', 'common'])
  const { state, stock, onAdd } = useTransactions()
  const revalidator = useRevalidator()
  const titleId = useId()
  const entries = state.log?.transactions ?? []
  const full = entries.length >= MAX_TRANSACTIONS_PER_STOCK
  const addDisabled = state.status !== 'ready' || full
  return (
    <Card aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-baseline gap-x-2">
          <h2 id={titleId} tabIndex={-1} data-transactions-heading="">
            {t('shares:section.title')}
          </h2>
          {state.status === 'ready' && entries.length > 0 ? (
            <span className="text-sm font-normal text-muted-foreground">{t('shares:section.count', { count: entries.length })}</span>
          ) : null}
        </CardTitle>
        {state.status === 'ready' && entries.length > 0 ? (
          <CardAction>
            <Button type="button" variant="outline" size="sm" aria-disabled={addDisabled} onClick={(e) => !addDisabled && onAdd(e.currentTarget)}>
              <PlusIcon aria-hidden="true" />
              {t('shares:position.addTrade')}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {state.status === 'loading' ? (
          <div aria-busy="true" className="space-y-3">
            <span className="sr-only">{t('shares:section.loading')}</span>
            <Skeleton className="h-4 w-[30%] motion-reduce:animate-none" />
            <Skeleton className="h-4 w-[90%] motion-reduce:animate-none" />
            <Skeleton className="h-4 w-[60%] motion-reduce:animate-none" />
          </div>
        ) : state.status === 'error' ? (
          <Alert>
            <TriangleAlertIcon aria-hidden="true" />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{t('shares:section.loadFailed')}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-disabled={revalidator.state !== 'idle'}
                onClick={() => revalidator.state === 'idle' && void revalidator.revalidate()}
              >
                {revalidator.state !== 'idle' ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {t('common:retry')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : entries.length === 0 ? (
          <div className="space-y-3 py-4">
            <p className="text-sm text-muted-foreground">{t('shares:section.emptyBody')}</p>
            <Button type="button" size="sm" aria-disabled={addDisabled} onClick={(e) => !addDisabled && onAdd(e.currentTarget)}>
              <PlusIcon aria-hidden="true" />
              {t('shares:position.addBuy')}
            </Button>
          </div>
        ) : (
          <>
            <Rows entries={entries} ticker={stock.ticker} />
            {full ? <p className="text-sm text-muted-foreground">{t('shares:section.limit', { limit: MAX_TRANSACTIONS_PER_STOCK })}</p> : null}
          </>
        )}
      </CardContent>
    </Card>
  )
}

