import { StarIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { Stock } from '@/features/stocks/types'
import { cn } from '@/lib/utils'
import { useFavorite } from './use-favorite'

type FavoriteButtonProps = {
  stock: Pick<Stock, 'id' | 'ticker' | 'favorite'>
  className?: string
  /** Called on every press, before the request: the table uses it to know which row the investor changed. */
  onPress?: (stock: Pick<Stock, 'id' | 'ticker' | 'favorite'>, wanted: boolean) => void
}

/**
 * The star toggle (ux-design.md §Spec: FavoriteButton). Its name is the same in both states and
 * `aria-pressed` carries the state; filled against outline tells it apart without colour. It shows the
 * new state at once and has no spinner. A press never opens the stock behind it.
 */
export function FavoriteButton({ stock, className, onPress }: FavoriteButtonProps) {
  const { t } = useTranslation('stocks')
  const { favorite, toggle } = useFavorite(stock)
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn('size-8 shrink-0', className)}
      aria-label={t('favorite.name', { ticker: stock.ticker })}
      aria-pressed={favorite}
      data-favorite={stock.id}
      onClick={(event) => {
        event.stopPropagation()
        onPress?.(stock, !favorite)
        toggle()
      }}
    >
      {/* Yellow fill; the outline is amber-600 in light mode because yellow alone is 1.6:1 on white (non-text needs 3:1). */}
      <StarIcon className={cn('size-4', favorite ? 'fill-yellow-400 text-amber-600 dark:text-yellow-400' : 'text-muted-foreground')} aria-hidden="true" />
    </Button>
  )
}
