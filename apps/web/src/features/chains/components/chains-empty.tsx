import { NetworkIcon, PlusIcon, UploadIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

/** FR-012, no saved stocks. */
export function NoStocksCard() {
  const { t } = useTranslation('chains')
  return (
    <Card className="items-center gap-3 py-12 text-center">
      <NetworkIcon className="size-8 text-muted-foreground" aria-hidden="true" />
      <h2 className="font-heading text-lg font-semibold">{t('empty.noStocksTitle')}</h2>
      <p className="text-sm text-muted-foreground">{t('empty.noStocksBody')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button asChild>
          <Link to="/stocks/new">
            <PlusIcon aria-hidden="true" />
            {t('empty.add')}
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/import-export">
            <UploadIcon aria-hidden="true" />
            {t('empty.import')}
          </Link>
        </Button>
      </div>
    </Card>
  )
}

/** FR-215, stocks saved but no chain saved: the way in is New chain; `noChainCount` stocks can be listed. */
export function NoChainsCard({ noChainCount, href, onNew }: { noChainCount: number; href: string; onNew: (button: HTMLButtonElement) => void }) {
  const { t } = useTranslation('chains')
  return (
    <Card className="items-center gap-3 px-4 py-12 text-center">
      <NetworkIcon className="size-8 text-muted-foreground" aria-hidden="true" />
      <h2 className="font-heading text-lg font-semibold">{t('empty.noChainsTitle')}</h2>
      <p className="max-w-prose text-sm text-muted-foreground">{t('empty.noChainsBody')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" data-new-chain onClick={(e) => onNew(e.currentTarget)}>
          <PlusIcon aria-hidden="true" />
          {t('newChain')}
        </Button>
        {noChainCount > 0 ? (
          <Button variant="outline" asChild>
            <Link to={href}>{t('empty.showNoChain', { count: noChainCount })}</Link>
          </Button>
        ) : null}
      </div>
    </Card>
  )
}
