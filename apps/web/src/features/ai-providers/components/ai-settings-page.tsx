import { AlertTriangleIcon, InfoIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLoaderData, useRevalidator } from 'react-router'
import { AI_PROVIDER_IDS } from '@investhesis/domain'
import { PageHeader } from '@/components/page-header'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import type { AiLoaderData } from '../ai-data'
import { readConnections } from '../ai-model'
import { ProviderCard } from './provider-card'

export function AiSettingsPage() {
  const { t } = useTranslation(['ai', 'common'])
  const loaded = useLoaderData() as AiLoaderData
  const revalidator = useRevalidator()
  const [announcement, setAnnouncement] = useState('')
  // A failed re-read after an action keeps the last good answer on screen.
  const [lastGood, setLastGood] = useState<Extract<AiLoaderData, { ok: true }> | null>(null)
  if (loaded.ok && lastGood !== loaded) setLastGood(loaded)
  const data = loaded.ok ? loaded : lastGood
  const connections = data ? readConnections(data.connections) : null
  const some = connections !== null && connections.size > 0
  const noneActive = some && ![...connections.values()].some((c) => c.active)

  return (
    <section className="space-y-6">
      <PageHeader title={t('ai:title')} description={t('ai:lead')} />
      <div className="mx-auto w-full max-w-3xl space-y-4">
        <Alert role="note">
          <InfoIcon aria-hidden="true" />
          <AlertDescription>{t('ai:notice')}</AlertDescription>
        </Alert>
        {data === null ? (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden="true" />
            <AlertTitle className="text-foreground">{t('ai:loadError')}</AlertTitle>
            <div className="col-start-2 mt-2">
              <Button variant="outline" size="sm" onClick={() => void revalidator.revalidate()}>
                {t('common:retry')}
              </Button>
            </div>
          </Alert>
        ) : !data.available ? (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden="true" />
            <AlertTitle className="text-foreground">{t('ai:unavailable.title')}</AlertTitle>
            <AlertDescription>{t('ai:unavailable.body')}</AlertDescription>
          </Alert>
        ) : (
          <>
            {noneActive ? <p className="text-sm">{t('ai:noActive')}</p> : null}
            {AI_PROVIDER_IDS.map((provider) => (
              <ProviderCard key={provider} provider={provider} connection={connections?.get(provider)} announce={setAnnouncement} />
            ))}
          </>
        )}
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  )
}
