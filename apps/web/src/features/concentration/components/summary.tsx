import { CircleCheckIcon, InfoIcon, TriangleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useLensLabels } from '@/i18n/labels'
import { chainNamesOf } from '@/features/stock-filters/chain-names'
import { groupText, settingsLine, type Plan, type Settings } from '../concentration-model'

/** The flagged-groups summary. `role="status"`, not an alert: a regroup that changes the flags is announced politely. */
export function FlagSummary({ plan, settings, lensKey }: { plan: Plan; settings: Settings; lensKey: string }) {
  const { t } = useTranslation('concentration')
  const labels = useLensLabels()
  const chainNames = chainNamesOf(plan.inScope)
  const by = plan.measure === 'value' ? t('summary.byValue') : t('summary.byCount')
  const threshold = settings.concentrationThreshold
  const n = plan.flagged.length
  return (
    <Alert role="status">
      {n === 0 ? <CircleCheckIcon aria-hidden="true" /> : <TriangleAlertIcon aria-hidden="true" className="text-destructive" />}
      <AlertTitle>
        {n === 0 ? t('summary.none', { threshold, by }) : t('summary.flagged', { count: n, threshold, by })}
      </AlertTitle>
      <AlertDescription>
        {n > 0 ? (
          <ul>
            {plan.flagged.map((g) => (
              <li key={g.label}>{t('summary.flaggedItem', { label: groupText(labels, lensKey, g, chainNames), share: String(plan.measure === 'value' ? g.valueShare : g.countShare) })}</li>
            ))}
          </ul>
        ) : null}
        <p className="text-muted-foreground">{settingsLine(settings, t)}</p>
      </AlertDescription>
    </Alert>
  )
}

/** One note per correction made to the address. */
export function FallbackNotes({ notes }: { notes: readonly string[] }) {
  return notes.map((note) => (
    <Alert key={note} role="status">
      <InfoIcon aria-hidden="true" />
      <AlertDescription>{note}</AlertDescription>
    </Alert>
  ))
}
