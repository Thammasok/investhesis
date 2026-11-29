import { LayoutListIcon, WorkflowIcon } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { ChainsViewMode } from '../chains-model'

const ITEM = 'data-[state=on]:bg-accent data-[state=on]:text-foreground'

/**
 * Lanes | Graph (FR-101). It is a `multiple` group holding one value so that the items are `aria-pressed`
 * buttons in a labelled group, as the spec says (a `single` Radix group is a radio group); pressing the
 * pressed item empties it, which is ignored, so the group is never empty.
 */
export function ViewSwitch({ view, onChange }: { view: ChainsViewMode; onChange: (view: ChainsViewMode) => void }) {
  const { t } = useTranslation('chains')
  const labelId = useId()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span id={labelId} className="text-sm font-medium">
        {t('view.label')}
      </span>
      <ToggleGroup
        type="multiple"
        role="group"
        variant="outline"
        size="sm"
        aria-labelledby={labelId}
        className="max-w-full flex-wrap"
        value={[view]}
        onValueChange={(next) => {
          const picked = next.find((v) => v !== view)
          if (picked === 'lanes' || picked === 'graph') onChange(picked)
        }}
      >
        <ToggleGroupItem value="lanes" className={ITEM}>
          <LayoutListIcon aria-hidden="true" />
          {t('view.lanes')}
        </ToggleGroupItem>
        <ToggleGroupItem value="graph" className={ITEM}>
          <WorkflowIcon aria-hidden="true" />
          {t('view.graph')}
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}
