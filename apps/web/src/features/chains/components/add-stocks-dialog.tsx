import { CHAIN_AREAS, CHAIN_LIMITS, type ChainArea } from '@investhesis/domain'
import { CheckIcon, Loader2Icon, SearchIcon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { Stock } from '@/features/stocks/types'
import { cn } from '@/lib/utils'
import { asJson, positionOfArea, type ChainsActionResult } from '../chains-data'
import { candidatesOf } from '../chains-model'

export type StocksAdded = Extract<ChainsActionResult, { intent: 'add-stocks'; ok: true }>

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The chain to add to; kept while the dialog closes so its content does not change under the animation. */
  chain: { id: string; name: string } | null
  /** Where the stocks go to start with: the area whose [+] opened the dialog, or No position. */
  area: ChainArea
  /** Every saved stock, in view or not (OQ-204); the ones already in the chain are left out here. */
  stocks: readonly Stock[]
  /** Focus returns here on cancel. After an add the page moves focus itself, so it clears this first. */
  returnFocusTo: React.RefObject<HTMLElement | null>
  onAdded: (result: StocksAdded) => void
}

/** Case-insensitive substring match on ticker and name (cmdk's fuzzy match would match `pt` against `Microsoft`). */
const matches = (stock: Stock, query: string) => `${stock.ticker} ${stock.name}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
/** Add stocks to a chain: a multi-select listbox with search, a position, and a count on the button. */
export function AddStocksDialog({ open, onOpenChange, chain, area, stocks, returnFocusTo, onAdded }: Props) {
  // A request in flight keeps the dialog open: closing would unmount the fetcher and drop its answer.
  const busyRef = useRef(false)
  return (
    <Dialog open={open} onOpenChange={(next) => (next || !busyRef.current) && onOpenChange(next)}>
      <DialogContent
        // `minmax(0, 1fr)`: an auto grid track grows to the widest row, so a long (Thai) company name pushed the
        // search box and list past the dialog's edge instead of being truncated.
        className="grid-cols-[minmax(0,1fr)] sm:max-w-lg"
        onOpenAutoFocus={(event) => {
          // Focus starts in the search box (or the Close button of an empty dialog), not on the first control in DOM order.
          event.preventDefault()
          document.querySelector<HTMLElement>('[data-slot="dialog-content"] [data-autofocus]')?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          returnFocusTo.current?.focus()
        }}
      >
        {chain ? (
          <AddForm
            chain={chain}
            area={area}
            stocks={stocks}
            busyRef={busyRef}
            onClose={() => onOpenChange(false)}
            onAdded={(result) => {
              onAdded(result)
              onOpenChange(false)
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function AddForm({
  chain,
  area,
  stocks,
  busyRef,
  onClose,
  onAdded,
}: {
  chain: { id: string; name: string }
  area: ChainArea
  stocks: readonly Stock[]
  busyRef: React.RefObject<boolean>
  onClose: () => void
  onAdded: (result: StocksAdded) => void
}) {
  const { t } = useTranslation(['chains', 'common'])
  const fetcher = useFetcher<ChainsActionResult>()
  const handled = useRef<unknown>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [position, setPosition] = useState<ChainArea>(area)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  // The answer the investor has moved past (changed the selection): it no longer shows.
  const [dismissed, setDismissed] = useState<unknown>(null)
  const [active, setActive] = useState<string | null>(null)

  const candidates = useMemo(() => candidatesOf(stocks, chain.id), [stocks, chain.id])
  const shown = useMemo(() => (query.trim() === '' ? candidates : candidates.filter((s) => matches(s, query))), [candidates, query])
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data?.intent === 'add-stocks' ? fetcher.data : undefined
  const count = picked.size
  const tooMany = count > CHAIN_LIMITS.addMax

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    busyRef.current = false
    if (result.ok) onAdded(result)
  })

  const toggle = (id: string) => {
    setDismissed(fetcher.data ?? null)
    setPicked((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  const submit = () => {
    if (busyRef.current || count === 0 || tooMany) return
    busyRef.current = true
    const stockIds = candidates.filter((s) => picked.has(s.id)).map((s) => s.id)
    void fetcher.submit(
      asJson({ intent: 'add-stocks', chainId: chain.id, name: chain.name, stockIds, position: positionOfArea(position) }),
      { method: 'post', encType: 'application/json' },
    )
  }

  const move = (to: number) => {
    const target = shown[Math.min(Math.max(to, 0), shown.length - 1)]
    if (!target) return
    setActive(target.id)
    listRef.current?.querySelector<HTMLElement>(`[data-stock-id="${CSS.escape(target.id)}"]`)?.focus()
  }
  const onOptionKey = (event: KeyboardEvent, index: number, id: string) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      toggle(id)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      move(index + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      move(index - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      move(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      move(shown.length - 1)
    }
  }

  const shownResult = result && result !== dismissed && !result.ok ? result : undefined
  if (shownResult?.gone) {
    return (
      <div className="space-y-4">
        <DialogHeader>
          <DialogTitle>{t('chains:add.title', { name: chain.name })}</DialogTitle>
          <DialogDescription className="sr-only">{t('chains:add.description')}</DialogDescription>
        </DialogHeader>
        <Alert variant="destructive">
          <TriangleAlertIcon className="text-destructive" aria-hidden="true" />
          <AlertTitle className="text-foreground">{t('chains:dialog.goneTitle')}</AlertTitle>
          <AlertDescription className="text-foreground">{t('chains:dialog.goneBody')}</AlertDescription>
        </Alert>
        <DialogFooter>
          <Button type="button" onClick={onClose} data-autofocus>
            {t('chains:dialog.close')}
          </Button>
        </DialogFooter>
      </div>
    )
  }

  const noCandidates = candidates.length === 0
  const tickers = shownResult?.limit ? shownResult.limit.stockIds.map((id) => stocks.find((s) => s.id === id)?.ticker ?? id) : []
  const problem = shownResult
    ? shownResult.limit && tickers.length > 0
      ? t('chains:add.limit', { count: tickers.length, tickers: tickers.join(', '), max: CHAIN_LIMITS.chainsPerStock })
      : shownResult.message
    : null
  const firstShown = shown[0]?.id
  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t('chains:add.title', { name: chain.name })}</DialogTitle>
        <DialogDescription className="sr-only">{t('chains:add.description')}</DialogDescription>
      </DialogHeader>
      {noCandidates ? (
        <>
          <p role="status" className="text-sm">
            {stocks.length === 0 ? t('chains:add.noSaved') : t('chains:add.allIn')}
          </p>
          <DialogFooter>
            <Button type="button" onClick={onClose} data-autofocus>
              {t('chains:dialog.close')}
            </Button>
          </DialogFooter>
        </>
      ) : (
        <>
          <Field>
            <FieldLabel htmlFor="add-stocks-position">{t('chains:add.position')}</FieldLabel>
            <Select value={position} onValueChange={(next) => setPosition(next as ChainArea)} disabled={pending}>
              <SelectTrigger id="add-stocks-position" className="w-full sm:w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHAIN_AREAS.map((a) => (
                  <SelectItem key={a} value={a}>
                    {t(`chains:area.${a}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              data-autofocus
              value={query}
              placeholder={t('chains:add.search')}
              aria-label={t('chains:add.search')}
              disabled={pending}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // Enter would be ambiguous (pick or add?), so it does nothing; Down enters the list.
                if (event.key === 'Enter') event.preventDefault()
                else if (event.key === 'ArrowDown' && firstShown) {
                  event.preventDefault()
                  move(0)
                }
              }}
              className="h-8 w-full rounded-lg border border-input bg-transparent pr-2 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30"
            />
          </div>
          {shown.length === 0 ? (
            <p role="status" className="py-6 text-center text-sm">
              {t('chains:add.noMatch', { query: query.trim() })}
            </p>
          ) : (
            <ul
              ref={listRef}
              role="listbox"
              aria-multiselectable="true"
              aria-label={t('chains:add.list')}
              className="max-h-[45dvh] space-y-0.5 overflow-y-auto rounded-lg border p-1 sm:max-h-[50vh]"
            >
              {shown.map((stock, index) => {
                const on = picked.has(stock.id)
                return (
                  <li
                    key={stock.id}
                    role="option"
                    aria-selected={on}
                    data-stock-id={stock.id}
                    tabIndex={(active ?? firstShown) === stock.id ? 0 : -1}
                    onFocus={() => setActive(stock.id)}
                    onClick={() => !pending && toggle(stock.id)}
                    onKeyDown={(event) => !pending && onOptionKey(event, index, stock.id)}
                    className="flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-selected:bg-muted"
                  >
                    <span
                      aria-hidden="true"
                      className={cn('flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-muted-foreground', on && 'border-primary bg-primary text-primary-foreground')}
                    >
                      {on ? <CheckIcon className="size-3" /> : null}
                    </span>
                    <span className="font-medium">{stock.ticker}</span>{' '}
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{`${stock.name} · ${stock.market}`}</span>{' '}
                    {stock.holding !== null ? <Badge variant="secondary">{t('chains:entry.held')}</Badge> : null}
                  </li>
                )
              })}
            </ul>
          )}
          <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
            {count > 0 ? <span>{t('chains:add.selected', { count })}</span> : null}
            {tooMany ? <span className="ml-2">{t('chains:add.tooMany', { max: CHAIN_LIMITS.addMax })}</span> : null}
          </p>
          {problem ? (
            <Alert variant="destructive">
              <TriangleAlertIcon className="text-destructive" aria-hidden="true" />
              <AlertDescription className="text-foreground">{problem}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t('chains:dialog.cancel')}
            </Button>
            <Button type="button" disabled={count === 0 || tooMany || pending} onClick={submit}>
              {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
              {pending ? t('chains:add.adding') : count === 0 ? t('chains:add.addNone') : t('chains:add.add', { count })}
            </Button>
          </DialogFooter>
        </>
      )}
    </div>
  )
}
