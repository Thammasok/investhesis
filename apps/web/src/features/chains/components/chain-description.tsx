import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Longer than this (or more than three lines) the text is cut to three lines with a More toggle. */
const LONG_TEXT = 240

/** A chain's description, as text: cut to 3 lines with More / Less when longer (ux-design.md, Lanes annotations). */
export function ChainDescriptionText({ text }: { text: string }) {
  const { t } = useTranslation('chains')
  const id = useId()
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (el && !expanded) setOverflows(el.scrollHeight > el.clientHeight + 1)
  }, [text, expanded])
  const long = overflows || text.length > LONG_TEXT || text.split('\n').length > 3
  return (
    <div className="basis-full space-y-1">
      <p ref={ref} id={id} className={cn('text-sm text-muted-foreground whitespace-pre-line break-words', !expanded && 'line-clamp-3')}>
        {text}
      </p>
      {long ? (
        <Button type="button" variant="link" size="sm" className="h-auto p-0" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded((e) => !e)}>
          {expanded ? t('section.less') : t('section.more')}
        </Button>
      ) : null}
    </div>
  )
}
