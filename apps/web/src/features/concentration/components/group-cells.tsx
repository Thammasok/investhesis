import { ChevronRightIcon, TriangleAlertIcon } from 'lucide-react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useLensLabels } from '@/i18n/labels'
import { groupText, thb, type Plan } from '../concentration-model'
import { GroupTableContext } from './group-table-context'

type Group = Plan['groups'][number]

function useGroupTable() {
  const value = useContext(GroupTableContext)
  if (!value) throw new Error('Group cells render inside GroupTable')
  return value
}

function FlagBadge({ threshold }: { threshold: number }) {
  const { t } = useTranslation('concentration')
  return (
    // The outline badge's own border is 1.3:1 on the page, so it gets a visible one (TC-E-416: at least 3:1 in both themes).
    <Badge variant="outline" className="border-muted-foreground text-foreground">
      <TriangleAlertIcon aria-hidden="true" className="text-destructive" />
      {t('table.over', { threshold })}
    </Badge>
  )
}

export function HeadText({ column }: { column: 'group' | 'valueThb' | 'stocks' | 'share' | 'flag' }) {
  const { t } = useTranslation('concentration')
  return <>{t(`table.${column}`)}</>
}

/** The disclosure button and, below `sm`, the group's figures under it (the other columns are hidden there). */
export function GroupCell({ group, index }: { group: Group; index: number }) {
  const { t } = useTranslation(['concentration', 'stocks'])
  const labels = useLensLabels()
  const { view, isValue, chainNames, subId, open, toggle } = useGroupTable()
  const expanded = open.has(group.label)
  const stockLabel = t('stocks:count', { count: group.count })
  const groupName = groupText(labels, view.lens.key, group, chainNames)
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 h-auto min-h-8 max-w-full justify-start whitespace-normal text-left"
        aria-expanded={expanded}
        aria-controls={subId(index)}
        aria-label={t('concentration:table.showStocks', { group: groupName })}
        onClick={() => toggle(group.label)}
      >
        <ChevronRightIcon
          aria-hidden="true"
          data-state={expanded ? 'open' : 'closed'}
          className="transition-transform data-[state=open]:rotate-90 motion-reduce:transition-none"
        />
        {groupName}
      </Button>
      <div className="pl-6 text-xs text-muted-foreground sm:hidden">{isValue ? `${thb(group.value)} · ${stockLabel}` : stockLabel}</div>
    </>
  )
}

export function ValueCell({ group }: { group: Group }) {
  return <>{thb(group.value)}</>
}

export const CountCell = ({ group }: { group: Group }) => <>{group.count}</>

/** The Share figure with its decorative bar, and (by value) the over-threshold flag. */
export function ShareCell({ group }: { group: Group }) {
  const { isValue, threshold } = useGroupTable()
  const share = isValue ? group.valueShare : group.countShare
  const flagged = isValue ? group.valueFlag : group.countFlag
  return (
    <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:justify-end sm:gap-2">
      <div aria-hidden="true" className="hidden h-1.5 w-24 rounded-full bg-muted sm:block">
        <div className="h-full rounded-full bg-primary" style={{ width: `${share ?? 0}%`, maxWidth: '100%' }} />
      </div>
      <span>{share === null ? '—' : `${share}%`}</span>
      {isValue && flagged ? <FlagBadge threshold={threshold} /> : null}
    </div>
  )
}

/** The flag column of the by-count view. */
export function FlagCell({ group }: { group: Group }) {
  const { threshold } = useGroupTable()
  return group.countFlag ? <FlagBadge threshold={threshold} /> : null
}
