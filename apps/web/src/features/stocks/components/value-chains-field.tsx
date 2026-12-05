import { CHAIN_LIMITS, CHAIN_POSITIONS, chainKey, type Position } from '@investhesis/domain'
import { ChevronsUpDownIcon, PlusIcon, XIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command'
import { FieldError } from '@/components/ui/field'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useLensLabels } from '@/i18n/labels'
import { serverMessageText } from '@/i18n/messages'
import { cn } from '@/lib/utils'
import { CHOOSE_CHAIN, newRowKey, type ChainErrors, type ChainRow } from '../stock-form-model'
import { AddChainDialog } from './add-chain-dialog'
import { NONE } from './form-field-props'

export type { ChainChoice } from '../stocks-data'
import type { ChainChoice } from '../stocks-data'

type Props = {
  rows: ChainRow[]
  /** Every chain of the investor, from `GET /chains`. */
  chains: readonly ChainChoice[]
  onChange: (rows: ChainRow[]) => void
  errors: ChainErrors
  disabled?: boolean
}

type FocusTarget = { kind: 'picker'; key: string } | { kind: 'add' }

const codePoints = (text: string) => [...text].length

/** The Value chains section of the stock form (ux-design.md §Stock form, Value chains section): rows of chain + position, at most 20. */
export function ValueChainsField({ rows, chains, onChange, errors, disabled }: Props) {
  const { t } = useTranslation('stocks')
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // Where focus goes when the Add chain dialog has closed: the new row's picker after an add, else the Add chain button.
  const closeFocus = useRef<FocusTarget>({ kind: 'add' })
  const [focus, setFocus] = useState<{ target: FocusTarget; n: number } | null>(null)
  const atLimit = rows.length >= CHAIN_LIMITS.chainsPerStock

  useEffect(() => {
    if (!focus) return
    const selector = focus.target.kind === 'add' ? '[data-chain-add]' : `[data-chain-picker="${focus.target.key}"]`
    document.querySelector<HTMLElement>(selector)?.focus()
  }, [focus])

  const update = (key: string, patch: Partial<ChainRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  // Add chain opens a dialog; confirming appends the finished row and puts focus on its picker.
  const add = (chosen: { chainId: string | null; name: string; position: Position | '' }) => {
    const key = newRowKey()
    onChange([...rows, { key, ...chosen }])
    closeFocus.current = { kind: 'picker', key }
    setAdding(false)
  }

  const remove = (index: number) => {
    const next = rows.filter((_, i) => i !== index)
    onChange(next)
    const after = next[index]
    setFocus((f) => ({ target: after ? { kind: 'picker', key: after.key } : { kind: 'add' }, n: (f?.n ?? 0) + 1 }))
  }

  return (
    <div className="space-y-3">
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{t('chainsField.empty')}</p> : null}
      {rows.length > 0 ? (
        <div className="hidden grid-cols-[minmax(0,1fr)_10rem_2rem] gap-2 text-sm font-medium sm:grid" aria-hidden="true">
          <span>{t('chainsField.chain')}</span>
          <span>{t('chainsField.position')}</span>
          <span />
        </div>
      ) : null}
      {rows.map((row, index) => (
        <ChainRowView
          key={row.key}
          row={row}
          index={index}
          rows={rows}
          chains={chains}
          error={errors.rows[index]}
          disabled={disabled}
          open={openKey === row.key}
          onOpenChange={(next) => setOpenKey(next ? row.key : openKey === row.key ? null : openKey)}
          onChange={(patch) => update(row.key, patch)}
          onRemove={() => remove(index)}
        />
      ))}
      {errors.list ? <FieldError id="stock-chains-error">{serverMessageText(errors.list, t)}</FieldError> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" data-chain-add="" disabled={disabled} aria-disabled={atLimit || undefined} onClick={atLimit ? undefined : () => setAdding(true)} className={cn(atLimit && 'opacity-50')}>
          <PlusIcon aria-hidden="true" />
          {t('chainsField.add')}
        </Button>
        {atLimit ? <p className="text-sm text-muted-foreground">{t('chainsField.limit', { max: CHAIN_LIMITS.chainsPerStock })}</p> : null}
      </div>
      <AddChainDialog
        open={adding}
        onOpenChange={setAdding}
        chains={chains}
        rows={rows}
        onAdd={add}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = closeFocus.current
          closeFocus.current = { kind: 'add' }
          const selector = target.kind === 'add' ? '[data-chain-add]' : `[data-chain-picker="${target.key}"]`
          document.querySelector<HTMLElement>(selector)?.focus()
        }}
      />
    </div>
  )
}

type RowProps = {
  row: ChainRow
  index: number
  rows: ChainRow[]
  chains: readonly ChainChoice[]
  error: string | undefined
  disabled?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onChange: (patch: Partial<ChainRow>) => void
  onRemove: () => void
}

function ChainRowView({ row, index, rows, chains, error, disabled, open, onOpenChange, onChange, onRemove }: RowProps) {
  const { t } = useTranslation('stocks')
  const labels = useLensLabels()
  const { t: tLenses } = useTranslation('lenses')
  const [query, setQuery] = useState('')
  const n = index + 1
  const chosen = Boolean(row.chainId) || row.name.trim() !== ''
  const shownName = row.chainId ? (chains.find((c) => c.id === row.chainId)?.name ?? row.name) : row.name
  const errorId = `stock-chains-${row.key}-error`

  const usedElsewhere = new Set(rows.filter((r) => r.key !== row.key).map((r) => (r.chainId ? `id:${r.chainId}` : r.name.trim() ? `key:${chainKey(r.name)}` : '')))
  const free = chains.filter((c) => !usedElsewhere.has(`id:${c.id}`) && !usedElsewhere.has(`key:${chainKey(c.name)}`))
  const text = query.trim()
  const needle = chainKey(text)
  const shown = text ? free.filter((c) => chainKey(c.name).includes(needle)) : free
  // Create is offered only for a name no chain (used or free) has, and no other row is creating.
  const exists = chains.some((c) => chainKey(c.name) === needle) || usedElsewhere.has(`key:${needle}`)
  const canCreate = text !== '' && codePoints(text) <= 60 && !exists

  const pick = (patch: Partial<ChainRow>) => {
    onChange(patch)
    setQuery('')
    onOpenChange(false)
  }

  return (
    <fieldset className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_2rem]">
      <legend className="sr-only">{t('chainsField.legend', { n })}</legend>
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <Popover
          open={open}
          onOpenChange={(next) => {
            onOpenChange(next)
            if (!next) setQuery('')
          }}
        >
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              role="combobox"
              aria-expanded={open}
              aria-label={t('chainsField.rowLabel', { n })}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              data-chain-picker={row.key}
              disabled={disabled}
              className="w-full justify-between font-normal"
            >
              <span className={cn('min-w-0 truncate', !chosen && 'text-muted-foreground')}>{chosen ? shownName : t('chainsField.choose')}</span>
              {!row.chainId && chosen ? <Badge variant="outline" className="ml-2 shrink-0">{t('chainsField.new')}</Badge> : null}
              <ChevronsUpDownIcon aria-hidden="true" className="ml-auto shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
            <Command shouldFilter={false}>
              <CommandInput
                placeholder={t('chainsField.search')}
                value={query}
                onValueChange={setQuery}
                // Enter that ends an IME composition must not pick the highlighted item.
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) e.stopPropagation()
                }}
              />
              <CommandList>
                <CommandEmpty>{canCreate ? null : t('chainsField.noMatch')}</CommandEmpty>
                {shown.length > 0 ? (
                  <CommandGroup>
                    {shown.map((c) => (
                      <CommandItem key={c.id} value={c.id} onSelect={() => pick({ chainId: c.id, name: c.name })}>
                        <span className="min-w-0 truncate">{c.name}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ) : null}
                {canCreate ? (
                  <>
                    {shown.length > 0 ? <CommandSeparator /> : null}
                    <CommandGroup>
                      <CommandItem value="__create__" onSelect={() => pick({ chainId: null, name: text })}>
                        <PlusIcon aria-hidden="true" />
                        {t('chainsField.create', { text })}
                      </CommandItem>
                    </CommandGroup>
                  </>
                ) : null}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>
      <Select
        value={row.position === '' ? NONE : row.position}
        onValueChange={(v) => onChange({ position: v === NONE ? '' : (v as Position) })}
        disabled={disabled}
      >
        <SelectTrigger className="w-full" aria-label={t('chainsField.positionIn', { chain: chosen ? shownName : t('chainsField.rowName', { n }) })}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{tLenses('noPosition')}</SelectItem>
          {CHAIN_POSITIONS.map((p) => (
            <SelectItem key={p} value={p}>
              {labels.lensValue('valueChainPosition', p)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={disabled}
        aria-label={chosen ? t('chainsField.remove', { chain: shownName }) : t('chainsField.removeRow', { n })}
        onClick={onRemove}
      >
        <XIcon aria-hidden="true" />
      </Button>
      {error ? (
        <FieldError id={errorId} className="col-span-2 sm:col-span-3">
          {error === CHOOSE_CHAIN ? t('chainsField.chooseError') : serverMessageText(error, t)}
        </FieldError>
      ) : null}
    </fieldset>
  )
}
