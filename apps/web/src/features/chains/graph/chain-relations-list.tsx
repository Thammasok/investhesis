import type { Relation } from '@investhesis/domain'
import { ChevronRightIcon } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import type { Stock } from '@/features/stocks/types'

type Props = {
  drawn: readonly Relation[]
  leaveChain: number
  stocksById: ReadonlyMap<string, Stock>
}

/** The legend, the note and the text list of the arrows: the information does not depend on seeing the canvas (FR-310). */
export function ChainRelationsList({ drawn, leaveChain, stocksById }: Props) {
  const { t } = useTranslation('relations')
  const listId = useId()
  const note =
    drawn.length === 0
      ? [t('chain.none'), leaveChain > 0 ? t('chain.noneOutside', { count: leaveChain }) : ''].filter(Boolean).join(' ')
      : `${t('chain.shown', { count: drawn.length })}${leaveChain > 0 ? ` · ${t('chain.outside', { count: leaveChain })}` : ''}.`
  const name = (id: string) => stocksById.get(id)?.ticker ?? id
  const link = (id: string) => (
    <Link to={`/stocks/${id}`} className="rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring">
      {name(id)}
    </Link>
  )
  return (
    <div className="space-y-2">
      {drawn.length > 0 ? <p className="text-xs text-muted-foreground">{t('chain.legend')}</p> : null}
      <p role="status" className="text-sm text-muted-foreground tabular-nums">
        {note}
      </p>
      {drawn.length > 0 ? (
        <Collapsible>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="group/trigger" aria-controls={listId}>
              <ChevronRightIcon className="transition-transform group-data-[state=open]/trigger:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
              {t('chain.listTitle')} ({drawn.length})
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul id={listId} className="space-y-1 pl-4 text-sm">
              {drawn.map((r) => (
                <li key={r.id}>
                  {link(r.fromId)} {r.kind === 'supplies' ? t('chain.supplies') : t('chain.competes')} {link(r.toId)}
                  {r.kind === 'supplies' && r.role ? ` · ${r.role}` : ''}
                  {r.kind === 'supplies' && r.criticality ? ` · ${t(`criticality.${r.criticality}`)}` : ''}
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  )
}
