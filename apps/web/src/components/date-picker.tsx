import { CalendarIcon } from 'lucide-react'
import { useState, type Ref } from 'react'
import { enUS, th } from 'date-fns/locale'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'
import { cn } from '@/lib/utils'

const pad = (n: number) => String(n).padStart(2, '0')
/** `YYYY-MM-DD` read as that local calendar day (never through a UTC parse, so no zone shift). */
const toDate = (text: string): Date | undefined => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!m) return undefined
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(date.getTime()) ? undefined : date
}
const toText = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

type Props = {
  id: string
  /** `YYYY-MM-DD`, or `''` for none. */
  value: string
  onChange: (value: string) => void
  /** The latest day that can be picked, `YYYY-MM-DD`. */
  max?: string
  disabled?: boolean
  triggerRef?: Ref<HTMLButtonElement>
  /** `dropdown` adds month and year selects up to `max`, for days that can be far back (the default is a label with arrows). */
  captionLayout?: 'label' | 'dropdown'
  'aria-label'?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

/** shadcn's Date Picker: a button that opens a Calendar in a Popover. The value stays the `YYYY-MM-DD` text. */
export function DatePicker({ id, value, onChange, max, disabled, triggerRef, captionLayout = 'label', 'aria-label': ariaLabel, ...aria }: Props) {
  const { i18n } = useTranslation()
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const [open, setOpen] = useState(false)
  const selected = toDate(value)
  const latest = max ? toDate(max) : undefined
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          ref={triggerRef}
          type="button"
          variant="outline"
          disabled={disabled}
          // The name keeps the visible day in it (WCAG 2.5.3), so an `aria-label` is the label followed by the day.
          {...(ariaLabel ? { 'aria-label': selected ? `${ariaLabel}, ${formatDay(value, lng)}` : ariaLabel } : {})}
          data-empty={selected ? undefined : true}
          className={cn('w-full justify-start gap-2 font-normal tabular-nums', !selected && 'text-muted-foreground')}
          {...aria}
        >
          <CalendarIcon aria-hidden="true" />
          {selected ? formatDay(value, lng) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          required
          selected={selected}
          defaultMonth={selected ?? latest}
          captionLayout={captionLayout}
          {...(captionLayout === 'dropdown' && latest ? { endMonth: latest } : {})}
          disabled={latest ? { after: latest } : undefined}
          locale={lng === 'th' ? th : enUS}
          onSelect={(day) => {
            onChange(toText(day))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
