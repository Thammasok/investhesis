import { InfoIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

/** FR-006: how many stocks in view have no chain, and a link to them. */
export function NoChainNote({ count, href }: { count: number; href: string }) {
  const { t } = useTranslation(['chains', 'stocks'])
  return (
    <Alert role="status">
      <InfoIcon aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p>{t('chains:notes.noChain', { count, stocks: t('stocks:count', { count }) })}</p>
        <Button variant="link" size="sm" className="h-auto p-0" asChild>
          <Link to={href}>{t('chains:notes.showThem')}</Link>
        </Button>
      </div>
    </Alert>
  )
}

/** FR-005: a held USD stock with amounts has no rate to value it, so it is left out. Shown once for the page. */
export function RateNote() {
  const { t } = useTranslation('chains')
  return (
    <Alert role="status">
      <InfoIcon aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p>{t('notes.rate')}</p>
        <Button variant="link" size="sm" className="h-auto p-0" asChild>
          <Link to="/concentration">{t('notes.setRate')}</Link>
        </Button>
      </div>
    </Alert>
  )
}

/** FR-013: the brief's constraint, as on the concentration page. */
export function AdviceNote() {
  const { t } = useTranslation('chains')
  return <p className="text-sm text-muted-foreground">{t('notes.advice')}</p>
}

/** OQ-201: a scope, search or filter hides the chains that have no stock in view. */
export function HiddenChainsNote({ count }: { count: number }) {
  const { t } = useTranslation('chains')
  return (
    <Alert role="status">
      <InfoIcon aria-hidden="true" />
      <p>{t('notes.hiddenEmpty', { count })}</p>
    </Alert>
  )
}
