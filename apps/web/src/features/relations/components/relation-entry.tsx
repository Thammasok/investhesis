import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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

/** One entry: the party line, the criticality, the role, the note (clamped, More / Less) and the menu. */
export function RelationEntry({ party, relation, via, menu }: Props) {
  const { t } = useTranslation('relations')
  const [expanded, setExpanded] = useState(false)
  const note = relation.note
  const long = note !== null && (note.length > CLAMP || note.includes('\n'))
  const ticker = tickerLine(party)
  const held = party.type === 'stock' && party.held
  return (
    <li className="flex items-start gap-2 p-3" data-relation-entry={relation.id}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {party.type === 'stock' ? (
            <Link to={`/stocks/${party.id}`} className="rounded-sm font-medium break-words underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring">
              {party.name}
            </Link>
          ) : (
            <span className="font-medium break-words">{party.name}</span>
          )}
          {ticker ? <span className="text-sm text-muted-foreground">{ticker}</span> : null}
          {party.type === 'company' ? (
            <Badge variant="outline" className="border-muted-foreground">
              {t('badge.outside')}
            </Badge>
          ) : null}
          {held ? <Badge variant="secondary">{t('badge.held')}</Badge> : null}
          {relation.criticality ? (
            <Badge variant="outline" className="sm:ml-auto">
              {t(`criticality.${relation.criticality}`)}
            </Badge>
          ) : null}
        </div>
        {via && via.length > 0 ? <p className="text-sm text-muted-foreground break-words">{t('entry.via', { names: via.map((p) => p.name).join(', ') })}</p> : null}
        {relation.role ? <p className="text-sm text-muted-foreground break-words">{relation.role}</p> : null}
        {note ? (
          <div className="text-sm text-muted-foreground">
            <p className={`break-words whitespace-pre-line ${expanded ? '' : 'line-clamp-2'}`}>{note}</p>
            {long ? (
              <Button type="button" variant="link" size="sm" className="h-auto p-0" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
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
