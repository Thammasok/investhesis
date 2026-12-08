import { useTranslation } from 'react-i18next'
import { SelectItem } from '@/components/ui/select'
import type { PortfolioChoice } from '../types'

/** One option of a Portfolio select: the name, then its currency or the italic "Currency not set". */
export function PortfolioOption({ portfolio }: { portfolio: PortfolioChoice }) {
  const { t } = useTranslation('portfolios')
  return (
    <SelectItem value={portfolio.id}>
      {portfolio.name}{' '}
      {portfolio.currency ? <span className="text-muted-foreground">· {portfolio.currency}</span> : <span className="text-muted-foreground italic">· {t('currency.notSet')}</span>}
    </SelectItem>
  )
}
