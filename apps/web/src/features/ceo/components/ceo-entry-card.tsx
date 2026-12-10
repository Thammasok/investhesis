import { PencilIcon, Trash2Icon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useLensLabels } from '@/i18n/labels'
import { cn } from '@/lib/utils'
import { needsClamp } from '../format'
import type { CeoYear } from '../types'

type CeoEntryCardProps = {
  entry: CeoYear
  onEdit?: (() => void) | undefined
  onDelete?: (() => void) | undefined
}

/** One year. Every piece of text is rendered as text, so markup in a name or note is shown, never run. */
export function CeoEntryCard({ entry, onEdit, onDelete }: CeoEntryCardProps) {
  const { t } = useTranslation('ceo')
  const labels = useLensLabels()
  const noteId = useId()
  const [expanded, setExpanded] = useState(false)
  const clampable = entry.note !== null && needsClamp(entry.note)

  return (
    <article className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <time dateTime={String(entry.year)} className="text-sm font-semibold tabular-nums">
          {entry.year}
        </time>
        <span className="text-sm wrap-anywhere">{entry.ceoName}</span>
        <Badge variant="secondary">{labels.lensValue('ceoStyle', entry.style)}</Badge>
        <div className="ms-auto flex items-center gap-1">
          <Button type="button" variant="ghost" size="icon-sm" data-ceo-edit={entry.id} aria-label={t('entry.edit', { year: entry.year })} onClick={onEdit}>
            <PencilIcon aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" data-ceo-delete={entry.id} aria-label={t('entry.delete', { year: entry.year })} onClick={onDelete}>
            <Trash2Icon aria-hidden="true" />
          </Button>
        </div>
      </div>
      {entry.note !== null ? (
        <p id={noteId} className={cn('max-w-prose text-sm wrap-anywhere whitespace-pre-wrap', clampable && !expanded && 'line-clamp-2')}>
          {entry.note}
        </p>
      ) : null}
      {clampable ? (
        <Button type="button" variant="link" size="sm" className="px-0" aria-expanded={expanded} aria-controls={noteId} onClick={() => setExpanded((v) => !v)}>
          {expanded ? t('entry.showLess') : t('entry.showMore')}
        </Button>
      ) : null}
    </article>
  )
}
