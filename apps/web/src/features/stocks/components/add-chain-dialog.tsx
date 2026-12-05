import { CHAIN_POSITIONS, chainKey, type Position } from '@investhesis/domain'
import { CheckIcon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useLensLabels } from '@/i18n/labels'
import type { ChainRow } from '../stock-form-model'
import { NONE } from './form-field-props'
import type { ChainChoice } from '../stocks-data'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Every chain of the investor, from `GET /chains`. */
  chains: readonly ChainChoice[]
  /** The rows already in the form: their chains are not offered again. */
  rows: readonly ChainRow[]
  onAdd: (row: { chainId: string | null; name: string; position: Position | '' }) => void
  /** Radix returns focus to the opener; the field decides instead (the new row after an add). */
  onCloseAutoFocus: (event: Event) => void
}

const codePoints = (text: string) => [...text].length

/** Picks a chain (or types a new name) and a position, then adds one row to the stock form's Value chains card. */
export function AddChainDialog({ open, onOpenChange, chains, rows, onAdd, onCloseAutoFocus }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        {/* Mounted with the dialog, so every opening starts with nothing chosen. */}
        <AddChainForm chains={chains} rows={rows} onAdd={onAdd} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function AddChainForm({ chains, rows, onAdd, onCancel }: Omit<Props, 'open' | 'onOpenChange' | 'onCloseAutoFocus'> & { onCancel: () => void }) {
  const { t } = useTranslation(['stocks', 'common', 'lenses'])
  const labels = useLensLabels()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<{ chainId: string | null; name: string } | null>(null)
  const [position, setPosition] = useState<Position | ''>('')

  const used = new Set(rows.map((r) => (r.chainId ? `id:${r.chainId}` : r.name.trim() ? `key:${chainKey(r.name)}` : '')))
  const free = chains.filter((c) => !used.has(`id:${c.id}`) && !used.has(`key:${chainKey(c.name)}`))
  const text = query.trim()
  const needle = chainKey(text)
  const shown = text ? free.filter((c) => chainKey(c.name).includes(needle)) : free
  // Create is offered only for a name no chain (used or free) has.
  const exists = chains.some((c) => chainKey(c.name) === needle) || used.has(`key:${needle}`)
  const canCreate = text !== '' && codePoints(text) <= 60 && !exists
  const isPicked = (id: string | null) => picked !== null && picked.chainId === id

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('stocks:chainsField.dialog.title')}</DialogTitle>
        <DialogDescription>{t('stocks:chainsField.dialog.description')}</DialogDescription>
      </DialogHeader>
      <Command shouldFilter={false} className="rounded-lg border">
        <CommandInput
          autoFocus
          placeholder={t('stocks:chainsField.search')}
          value={query}
          onValueChange={setQuery}
          // Enter that ends an IME composition must not pick the highlighted item.
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) e.stopPropagation()
          }}
        />
        <CommandList className="max-h-56">
          <CommandEmpty>{canCreate ? null : t('stocks:chainsField.noMatch')}</CommandEmpty>
          {shown.length > 0 ? (
            <CommandGroup>
              {shown.map((c) => (
                <CommandItem key={c.id} value={c.id} data-checked={isPicked(c.id) || undefined} onSelect={() => setPicked({ chainId: c.id, name: c.name })}>
                  <span className="min-w-0 truncate">{c.name}</span>
                  {isPicked(c.id) ? <CheckIcon aria-hidden="true" className="ml-auto" /> : null}
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}
          {canCreate ? (
            <>
              {shown.length > 0 ? <CommandSeparator /> : null}
              <CommandGroup>
                <CommandItem value="__create__" onSelect={() => setPicked({ chainId: null, name: text })}>
                  <PlusIcon aria-hidden="true" />
                  {t('stocks:chainsField.create', { text })}
                </CommandItem>
              </CommandGroup>
            </>
          ) : null}
        </CommandList>
      </Command>
      <p className="min-h-5 text-sm" aria-live="polite">
        {picked ? t('stocks:chainsField.dialog.chosen', { name: picked.name }) : t('stocks:chainsField.dialog.none')}
      </p>
      <Field>
        <FieldLabel htmlFor="add-chain-position">{t('stocks:chainsField.position')}</FieldLabel>
        <Select value={position === '' ? NONE : position} onValueChange={(v) => setPosition(v === NONE ? '' : (v as Position))}>
          <SelectTrigger id="add-chain-position" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t('lenses:noPosition')}</SelectItem>
            {CHAIN_POSITIONS.map((p) => (
              <SelectItem key={p} value={p}>
                {labels.lensValue('valueChainPosition', p)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('common:cancel')}
        </Button>
        <Button type="button" disabled={!picked} onClick={() => picked && onAdd({ ...picked, position })}>
          {t('stocks:chainsField.dialog.confirm')}
        </Button>
      </DialogFooter>
    </>
  )
}
