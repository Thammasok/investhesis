import { ArrowRightIcon, PencilIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useLensLabels } from '@/i18n/labels'
import type { Stock } from '../types'

/** The stock's chains and positions, each a link to that chain in the Graph view (ux-design.md §Stock page, Value chains card). */
export function StockChainsCard({ stock, className }: { stock: Stock; className?: string }) {
  const { t } = useTranslation(['stocks', 'lenses'])
  const labels = useLensLabels()
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>
          <h2>{t('stocks:chainsField.title')}</h2>
        </CardTitle>
        <CardAction>
          <Button variant="outline" size="sm" asChild>
            <Link to={`/stocks/${stock.id}/edit`}>
              <PencilIcon aria-hidden="true" />
              {t('stocks:chainsField.edit')}
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {stock.chains.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('stocks:chainsField.empty')}</p>
        ) : (
          <ul className="space-y-1">
            {stock.chains.map((chain) => (
              <li key={chain.chainId}>
                <Link
                  to={`/chains?view=graph&chain=${encodeURIComponent(chain.chainId)}`}
                  className="group flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="min-w-0 font-medium break-words">{chain.name}</span>
                  <span className="flex shrink-0 items-center gap-2 text-muted-foreground group-hover:text-accent-foreground">
                    {chain.position ? labels.lensValue('valueChainPosition', chain.position) : t('lenses:noPosition')}
                    <ArrowRightIcon aria-hidden="true" className="size-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
