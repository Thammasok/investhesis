import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

/** Show relations (FR-310): off by default, kept in the address as `rel=1`; it sends no request. */
export function RelationsSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useTranslation('relations')
  const id = useId()
  return (
    <div className="flex items-center gap-2">
      <Switch id={id} checked={on} onCheckedChange={onChange} />
      <Label htmlFor={id} className="text-sm font-medium">
        {t('chain.switchLabel')}
      </Label>
    </div>
  )
}
