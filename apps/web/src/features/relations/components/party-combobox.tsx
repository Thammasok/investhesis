import { ChevronsUpDownIcon, PlusIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { companyKey } from '@investhesis/domain'
import { NAME_LIMIT, cut, partyMatches, type PartyChoice } from '../relations-model'
import type { RelationReads } from '../types'

type Loaded = Awaited<ReturnType<RelationReads['readParties']>>
type State = { status: 'idle' | 'loading' | 'error' } | { status: 'ready'; data: Loaded }

type Props = {
  id: string
  reads: RelationReads
  value: PartyChoice | null
  onChange: (choice: PartyChoice) => void
  /** Ids left out of the list: the page's stock, and the supplier itself in Add supplier of X. */
  exclude?: readonly string[]
  /** Saved stocks only (the link picker): no companies and no Add outside company option. */
  stocksOnly?: boolean
  invalid?: boolean
  describedBy?: string | undefined
  disabled?: boolean
  autoFocus?: boolean
  /** Ticker parts of the company being linked: a saved stock with one of them is listed first. */
  preferTickers?: readonly string[] | undefined
}

/** One search over the saved stocks and the outside companies; the lists are read once per opening. */
export function PartyCombobox({ id, reads, value, onChange, exclude = [], stocksOnly = false, invalid, describedBy, disabled, autoFocus, preferTickers }: Props) {
  const { t } = useTranslation('relations')
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [state, setState] = useState<State>({ status: 'idle' })
  const reading = useRef(0)

  useEffect(() => {
    if (!open) return
    const run = ++reading.current
    setState({ status: 'loading' })
    reads.readParties().then(
      (data) => run === reading.current && setState({ status: 'ready', data }),
      () => run === reading.current && setState({ status: 'error' }),
    )
  }, [open, reads])

  const choose = (choice: PartyChoice) => {
    onChange(choice)
    setOpen(false)
    setQuery('')
  }

  const data = state.status === 'ready' ? state.data : null
  const stocks = (data?.stocks ?? []).filter((s) => !exclude.includes(s.id) && partyMatches(query, s.ticker, s.name))
  const companies = stocksOnly ? [] : (data?.companies ?? []).filter((c) => !exclude.includes(c.id) && partyMatches(query, c.name, c.tickerText))
  const typed = cut(query.trim(), NAME_LIMIT)
  const sameName = (data?.companies ?? []).some((c) => companyKey(c.name) === companyKey(typed))
  const canAdd = !stocksOnly && typed !== '' && !sameName
  const hit = (s: { ticker: string }) => Number(preferTickers?.includes(s.ticker) ?? false)
  const ordered = preferTickers && preferTickers.length > 0 ? [...stocks].sort((a, b) => hit(b) - hit(a)) : stocks

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          role="combobox"
          variant="outline"
          aria-expanded={open}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          disabled={disabled}
          autoFocus={autoFocus}
          className="w-full justify-between font-normal"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className={`truncate ${value ? '' : 'text-muted-foreground'}`}>{value ? value.name : t('dialog.companyPlaceholder')}</span>
            {value?.type === 'new' ? <Badge variant="outline">{t('dialog.newBadge')}</Badge> : null}
          </span>
          <ChevronsUpDownIcon aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder={t('dialog.companyPlaceholder')} value={query} onValueChange={(v) => setQuery(cut(v, NAME_LIMIT))} />
          <CommandList>
            {state.status === 'loading' ? <p className="p-3 text-sm text-muted-foreground">{t('combobox.loading')}</p> : null}
            {state.status === 'error' ? (
              <p role="alert" className="p-3 text-sm">
                {t('combobox.loadFailed')}
              </p>
            ) : null}
            {data && ordered.length === 0 && companies.length === 0 && !canAdd ? <CommandEmpty>{t('combobox.empty')}</CommandEmpty> : null}
            {ordered.length > 0 ? (
              <CommandGroup heading={t('combobox.savedStocks')}>
                {ordered.map((s) => (
                  <CommandItem key={s.id} value={`stock-${s.id}`} onSelect={() => choose({ type: 'stock', id: s.id, name: s.name })}>
                    <span className="font-medium tabular-nums">{s.ticker}</span>
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <Badge variant="outline" className="font-mono">
                      {s.market}
                    </Badge>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {companies.length > 0 ? (
              <CommandGroup heading={t('combobox.outside')}>
                {companies.map((c) => (
                  <CommandItem key={c.id} value={`company-${c.id}`} onSelect={() => choose({ type: 'company', id: c.id, name: c.name })}>
                    <span className="font-medium">{c.name}</span>
                    {c.tickerText ? <span className="min-w-0 flex-1 truncate text-muted-foreground">{c.tickerText}</span> : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {canAdd && data ? (
              <CommandGroup>
                <CommandItem value="add-outside" onSelect={() => choose({ type: 'new', name: typed })}>
                  <PlusIcon aria-hidden="true" />
                  {t('combobox.addOutside', { text: typed })}
                </CommandItem>
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
