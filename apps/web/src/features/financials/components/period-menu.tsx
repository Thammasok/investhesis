import { EllipsisIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { loose } from '@/i18n/loose-t'
import { readFinancialsView } from '../financials-model'
import type { FinancialPeriodHeader } from '../types'

type Props = {
  period: FinancialPeriodHeader
  onEdit: (period: FinancialPeriodHeader) => void
  onDelete: (period: FinancialPeriodHeader) => void
  /** Radix returns focus to the trigger when the menu closes; after a dialog opened from an item the panel decides. */
  chose: React.RefObject<boolean>
}

/** "2025-11-30 annual income statement": the period as the menu, the delete dialog and the toasts name it. */
export function usePeriodName() {
  const { t } = useTranslation('financials')
  const lt = loose(t)
  return (period: FinancialPeriodHeader, view: { statement: string; frequency: string }) =>
    t('periodName', {
      period: period.ttm ? t('table.ttm') : (period.periodEnd ?? ''),
      frequency: lt(`frequenciesLower.${view.frequency}`),
      statement: lt(`statementsLower.${view.statement}`),
    })
}

/** The menu in a period's column head: Edit and Delete. Its trigger carries `data-period-menu` so focus can be found again after a re-read. */
export function PeriodMenu({ period, onEdit, onDelete, chose }: Props) {
  const { t } = useTranslation('financials')
  const [params] = useSearchParams()
  const name = usePeriodName()(period, readFinancialsView(params))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" data-period-menu={period.id} aria-label={t('menu.label', { name })}>
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          // A dialog opened from an item: its own close puts focus back.
          if (chose.current) event.preventDefault()
          chose.current = false
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            chose.current = true
            onEdit(period)
          }}
        >
          <PencilIcon aria-hidden="true" />
          {t('menu.edit')}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            chose.current = true
            onDelete(period)
          }}
        >
          <Trash2Icon aria-hidden="true" />
          {t('menu.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
