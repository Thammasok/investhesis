import { Handle, Position, type NodeProps } from '@xyflow/react'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { countsText } from '../chains-model'
import { PADDING, STAGE_HEADER, type StageNode } from './chain-graph-model'

// The arrows leave and enter at the middle of the header, whatever the group's height.
const ARROW_TOP = (PADDING + STAGE_HEADER) / 2

/** A stage as a box: heading, counts line (or "No stocks") and two hidden handles for the arrows. */
export const StageGroupNode = memo(function StageGroupNode({ data }: NodeProps<StageNode>) {
  const { t } = useTranslation('chains')
  const valued = data.stocks.some((s) => s.value !== null)
  return (
    <div className="h-full w-full rounded-lg border border-muted-foreground bg-card px-3 pt-2">
      <h3 className="text-sm font-medium break-words">{t(`lane.${data.position}`)}</h3>
      {data.count === 0 ? (
        <p className="text-sm text-muted-foreground">{t('lane.noStocks')}</p>
      ) : (
        <p className="text-xs text-muted-foreground tabular-nums">
          {countsText({ count: data.count, held: data.held, value: data.value, valued, share: data.valueShare })}
        </p>
      )}
      <Handle type="target" position={Position.Left} isConnectable={false} style={{ top: ARROW_TOP }} />
      <Handle type="source" position={Position.Right} isConnectable={false} style={{ top: ARROW_TOP }} />
    </div>
  )
})
