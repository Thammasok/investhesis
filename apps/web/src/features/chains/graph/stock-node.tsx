import { Handle, Position, type NodeProps } from '@xyflow/react'
import { memo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { thb } from '@/features/concentration/concentration-model'
import type { StockNode as StockNodeType } from './chain-graph-model'

const FOCUS = 'rounded-md outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground'

/**
 * One stock as a link. Lines are blocks so the accessible name reads in words: ticker, Held, name, market, value, then the
 * stage (React Flow lays nodes out as siblings, so the stage is not otherwise part of the name). The market comes after
 * the name in the DOM but sits on the first line through the grid.
 */
export const StockNode = memo(function StockNode({ data }: NodeProps<StockNodeType>) {
  const { t } = useTranslation('chains')
  const { stock, held, value, area } = data
  const stage = <span className="sr-only">{t('graph.inStage', { stage: t(`lane.${area}`) })}</span>
  const body: ReactNode = (
    <>
      <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-2">
        <span className="text-sm font-medium">{stock.ticker}</span>{' '}
        {held ? <Badge variant="secondary">{t('entry.held')}</Badge> : null}
      </div>
      <div className="col-span-2 row-start-2 truncate text-xs text-muted-foreground" title={stock.name}>
        {stock.name}
      </div>
      <div className="col-start-2 row-start-1 ml-auto text-xs text-muted-foreground">
        {stock.market}
        {value === null ? stage : null}
      </div>
      {value !== null ? (
        <div className="col-span-2 row-start-3 text-xs tabular-nums">
          {thb(value)}
          {stage}
        </div>
      ) : null}
    </>
  )
  // Hidden anchors for the relation arrows (React Flow needs a handle at each end of an edge).
  const handles = (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  )
  const grid = 'grid h-full grid-cols-[minmax(0,1fr)_auto] content-center px-2 py-1 text-left'

  if (area !== 'NoPosition') {
    return (
      <Link to={`/stocks/${stock.id}`} className={`nodrag nopan ${grid} border border-muted-foreground bg-background hover:bg-accent ${FOCUS}`}>
        {handles}
        {body}
      </Link>
    )
  }
  // Links cannot nest: the stock link and Set position are two siblings.
  return (
    <div className="nodrag nopan relative h-full rounded-md border border-muted-foreground bg-background">
      {handles}
      <Link to={`/stocks/${stock.id}`} className={`${grid} hover:bg-accent ${FOCUS}`}>
        {body}
      </Link>
      <Link
        to={`/stocks/${stock.id}/edit`}
        aria-label={t('entry.setPositionOf', { ticker: stock.ticker })}
        className={`absolute right-2 bottom-1 inline-flex min-h-6 min-w-6 items-center text-xs underline underline-offset-2 ${FOCUS}`}
      >
        {t('entry.setPosition')}
      </Link>
    </div>
  )
})
