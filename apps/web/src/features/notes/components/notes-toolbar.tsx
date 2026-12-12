import { SearchIcon, XIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Field, FieldLabel } from '@/components/ui/field'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { StockOption } from '../notes-model'

/** The search box writes `q` once typing pauses (the list is read by the loader, ADR-004). */
export const SEARCH_PAUSE_MS = 250
const ALL = '__all__'

type Props = {
  /** `q` and `stock` of the address (not of the loaded list, which lags a read behind). */
  q: string
  stock: string | null
  stocks: readonly StockOption[]
  /** The result line: `12 notes` or `3 of 12 notes match`. */
  result: string
  onWrite: (change: { q?: string; stock?: string | null }) => void
  searchRef: RefObject<HTMLInputElement | null>
}

/** Search box, Stock select and the live result line of the Notes page. */
export function NotesToolbar({ q, stock, stocks, result, onWrite, searchRef }: Props) {
  const { t } = useTranslation('notes')
  // The box keeps its own text; `sent` holds what was written since the address last matched it, so the echo of an
  // earlier write never overwrites newer typing, while any other change (Back, Clear) replaces the text.
  const [text, setText] = useState(q)
  const textRef = useRef(text)
  useLayoutEffect(() => {
    textRef.current = text
  })
  const sent = useRef(new Set<string>())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    if (q === textRef.current.trim()) sent.current.clear()
    else if (!sent.current.has(q) && timer.current === undefined) {
      sent.current.clear()
      setText(q)
    }
  }, [q])
  useEffect(() => () => clearTimeout(timer.current), [])

  const type = (value: string) => {
    setText(value)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      timer.current = undefined
      sent.current.add(value.trim())
      onWrite({ q: value })
    }, SEARCH_PAUSE_MS)
  }
  const clear = () => {
    clearTimeout(timer.current)
    timer.current = undefined
    setText('')
    sent.current.add('')
    onWrite({ q: '' })
    searchRef.current?.focus()
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup className="w-full sm:w-72">
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchRef}
            type="search"
            aria-label={t('page.searchLabel')}
            placeholder={t('page.searchPlaceholder')}
            value={text}
            onChange={(event) => type(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && text !== '') {
                event.preventDefault()
                clear()
              }
            }}
          />
          {text !== '' ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" aria-label={t('page.clearSearch')} onClick={clear}>
                <XIcon aria-hidden="true" />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
        <Field className="w-full sm:w-60">
          <FieldLabel htmlFor="notes-stock" className="sr-only">
            {t('page.stockLabel')}
          </FieldLabel>
          <Select value={stock ?? ALL} onValueChange={(value) => onWrite({ stock: value === ALL ? null : value })}>
            <SelectTrigger id="notes-stock" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('page.allStocks')}</SelectItem>
              {stocks.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {t('page.stockOption', { ticker: s.ticker, name: s.name, count: s.count })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <p role="status" aria-live="polite" className="text-sm font-medium tabular-nums">
        {result}
      </p>
    </div>
  )
}
