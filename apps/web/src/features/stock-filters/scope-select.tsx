import { useTranslation } from 'react-i18next'
import { Field, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { PortfolioSummary } from '@investhesis/domain'
import type { ListSummary, Stock } from '@/features/stocks/types'
import { PORTFOLIO_SCOPE, stocksInScope } from './scope'

type Props = {
  scope: string
  stocks: readonly Stock[]
  lists: readonly ListSummary[]
  /** The investor's portfolios in name order; the group is left out when there are none. */
  portfolios?: readonly PortfolioSummary[]
  onChange: (scope: string) => void
  /** Id of the trigger, so a page can label or test it. */
  id?: string
  /** Hides the label visually (screen readers still get it), so the select lines up with a neighbouring control row. */
  inline?: boolean
}

/** The Scope select: All, Held and a Lists group, each with its count. Shared by `/concentration` and `/chains`. */
export function ScopeSelect({ scope, stocks, lists, portfolios = [], onChange, id = 'concentration-scope', inline = false }: Props) {
  const { t } = useTranslation('filters')
  const held = stocks.filter((s) => s.holding !== null).length
  return (
    <Field className="w-full sm:w-56">
      <FieldLabel htmlFor={id} className={inline ? 'sr-only' : undefined}>{t('scope.label')}</FieldLabel>
      <Select value={scope} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t('scope.all', { count: stocks.length })}</SelectItem>
          <SelectItem value="held">{t('scope.held', { count: held })}</SelectItem>
          <SelectItem value="favorites">{t('scope.favorites', { count: stocks.filter((s) => s.favorite).length })}</SelectItem>
          {portfolios.length > 0 ? (
            <SelectGroup>
              <SelectLabel>{t('scope.portfolios')}</SelectLabel>
              {portfolios.map((p) => (
                <SelectItem key={p.id} value={`${PORTFOLIO_SCOPE}${p.id}`}>
                  {t('scope.portfolio', { name: p.name, count: stocksInScope(stocks, `${PORTFOLIO_SCOPE}${p.id}`).length })}
                </SelectItem>
              ))}
            </SelectGroup>
          ) : null}
          {lists.length > 0 ? (
            <SelectGroup>
              <SelectLabel>{t('scope.lists')}</SelectLabel>
              {lists.map((list) => (
                <SelectItem key={list.id} value={list.id}>
                  {t('scope.list', { name: list.name, count: stocksInScope(stocks, list.id).length })}
                </SelectItem>
              ))}
            </SelectGroup>
          ) : null}
        </SelectContent>
      </Select>
    </Field>
  )
}
