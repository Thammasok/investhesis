import { ChevronsUpDownIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { StockRef } from '../cash-types'

type Props = {
  id: string
  stocks: readonly StockRef[]
  value: string
  /** What shows when `value` names no listed stock (the stock of a dividend was deleted). */
  fallback: string | null
  onChange: (stockId: string) => void
  invalid?: boolean
  describedBy?: string | undefined
  disabled?: boolean
  triggerRef?: (el: HTMLButtonElement | null) => void
}

/** The stocks traded in this portfolio, one search box (the party picker pattern: Popover + Command). */
export function StockCombobox({ id, stocks, value, fallback, onChange, invalid, describedBy, disabled, triggerRef }: Props) {
  const { t } = useTranslation('cash')
  const [open, setOpen] = useState(false)
  const picked = stocks.find((s) => s.id === value)
  const shown = picked ? `${picked.ticker} · ${picked.name}` : fallback
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          ref={triggerRef}
          type="button"
          role="combobox"
          variant="outline"
          aria-expanded={open}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className={`truncate ${shown ? '' : 'text-muted-foreground'}`}>{shown ?? t('dialog.stockPlaceholder')}</span>
          <ChevronsUpDownIcon aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder={t('dialog.stockSearch')} />
          <CommandList>
            <CommandEmpty>{t('dialog.stockEmpty')}</CommandEmpty>
            <CommandGroup>
              {stocks.map((s) => (
                <CommandItem
                  key={s.id}
                  value={`${s.ticker} ${s.name} ${s.id}`}
                  onSelect={() => {
                    onChange(s.id)
                    setOpen(false)
                  }}
                >
                  <span className="font-medium tabular-nums">{s.ticker}</span>
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <Badge variant="outline" className="font-mono">
                    {s.market}
                  </Badge>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
