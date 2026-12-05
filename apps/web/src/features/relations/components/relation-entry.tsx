import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { tickerLine } from '../relations-model'
import type { Party, Relation } from '../types'

type Props = {
  party: Party
  relation: Relation
  /** Tier-2: the suppliers it reaches this stock through. */
  via?: readonly Party[] | undefined
  menu: React.ReactNode
}

const CLAMP = 140

/** Badge tone by criticality, hottest first (all AA on their ground); the word stays, so colour is never the only signal. */
const CRITICALITY_TONE = {
  very_high: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-300',
  high: 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-300',
  medium: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300',
  low: 'bg-gray-200 text-gray-900 dark:bg-gray-800 dark:text-gray-200',
} satisfies Record<NonNullable<Relation['criticality']>, string>

/** One entry: the party line, the criticality, the role, the note (clamped, More / Less) and the menu. */
export function RelationEntry({ party, relation, via, menu }: Props) {
  const { t } = useTranslation('relations')
  const [expanded, setExpanded] = useState(false)
  const note = relation.note
  const long = note !== null && (note.length > CLAMP || note.includes('\n'))
  const ticker = tickerLine(party)
  const held = party.type === 'stock' && party.held
  return (
    <li className='flex items-center gap-2 p-3' data-relation-entry={relation.id}>
      <div className='min-w-0 flex-1 space-y-1'>
        <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
          {party.type === 'stock' ? (
            <Link
              to={`/stocks/${party.id}`}
              className='rounded-sm font-medium wrap-break-word underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring'
            >
              {party.name}
            </Link>
          ) : (
            <span className='font-medium wrap-break-word'>{party.name}</span>
          )}
          {ticker ? <span className='text-sm text-muted-foreground'>{ticker}</span> : null}
          {party.type === 'company' ? (
            <Badge variant='outline' className='border-muted-foreground'>
              {t('badge.outside')}
            </Badge>
          ) : null}
          {held ? <Badge variant='secondary'>{t('badge.held')}</Badge> : null}
          {relation.criticality ? (
            <Badge variant='secondary' className={cn('sm:ml-auto', CRITICALITY_TONE[relation.criticality])}>
              {t(`criticality.${relation.criticality}`)}
            </Badge>
          ) : null}
        </div>
        {via && via.length > 0 ? (
          <p className='text-sm text-muted-foreground wrap-break-word'>
            {t('entry.via', { names: via.map((p) => p.name).join(', ') })}
          </p>
        ) : null}
        {relation.role ? (
          <p className='text-sm text-muted-foreground wrap-break-word'>{relation.role}</p>
        ) : null}
        {note ? (
          <div className='text-sm text-muted-foreground'>
            <p className={`wrap-break-word whitespace-pre-line ${expanded ? '' : 'line-clamp-2'}`}>
              {note}
            </p>
            {long ? (
              <Button
                type='button'
                variant='link'
                size='sm'
                className='h-auto p-0'
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? t('entry.less') : t('entry.more')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {menu}
    </li>
  )
}
