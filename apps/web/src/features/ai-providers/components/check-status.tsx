import { AlertTriangleIcon, CheckCircle2Icon, CircleDashedIcon, BanIcon, CloudOffIcon, TimerIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AiCheckStatus } from '@investhesis/domain'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { formatInstantDay } from '@/lib/format-date'
import { isLanguage } from '@/i18n/i18n'
import { STATUS_TONE, type AiConnectionView } from '../ai-model'

const two = (n: number) => String(n).padStart(2, '0')

/** `12 Dec 2026, 14:05` in the browser's time zone (24-hour clock, CE year). */
function whenOf(iso: string, lng: 'en' | 'th'): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : `${formatInstantDay(iso, lng)}, ${two(date.getHours())}:${two(date.getMinutes())}`
}

const ICONS = {
  connected: CheckCircle2Icon,
  model_not_found: BanIcon,
  key_refused: AlertTriangleIcon,
  rate_limited: TimerIcon,
  unavailable: CloudOffIcon,
} as const satisfies Record<AiCheckStatus, unknown>

/** The status badge and the time of the last check. The icon carries the colour, the text always says the status. */
export function CheckStatus({ check }: { check: AiConnectionView['check'] }) {
  const { t, i18n } = useTranslation('ai')
  if (!check) {
    return (
      <Badge variant="outline" className="border-muted-foreground">
        <CircleDashedIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
        {t('card.notChecked')}
      </Badge>
    )
  }
  const Icon = ICONS[check.status]
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Badge variant="outline" className="border-muted-foreground text-foreground">
        <Icon className={cn('size-3.5', STATUS_TONE[check.status])} aria-hidden="true" />
        {t(`status.${check.status}`)}
      </Badge>
      <time dateTime={check.checkedAt} className="text-xs text-muted-foreground">
        {t('card.checkedAt', { when: whenOf(check.checkedAt, lng) })}
      </time>
    </span>
  )
}
