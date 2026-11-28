import { CircleCheckIcon, DownloadIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buildErrorCsv } from '../error-csv'
import { saveFile } from '@/lib/save-file'
import type { ImportSummary } from '../types'

export const ERROR_ROWS_FILENAME = 'investhesis-import-errors.csv'

/** Step 3: the counts, a link to the target list and (when rows failed) the error-rows CSV built here. */
export function SummaryPanel({ summary, onAnother }: { summary: ImportSummary; onAnother: () => void }) {
  const { t } = useTranslation('imports')
  const { targetList, created, skipped, updated, failed } = summary
  return (
    <div className="space-y-4">
      <Alert role="status">
        <CircleCheckIcon aria-hidden="true" />
        <AlertTitle>{t('summary.finished', { name: targetList.name })}</AlertTitle>
        <AlertDescription>{t('summary.counts', { created, skipped, updated, failed })}</AlertDescription>
      </Alert>
      <div className="flex flex-wrap gap-2">
        <Button asChild className="w-full sm:w-auto">
          <Link to={`/lists/${encodeURIComponent(targetList.id)}`}>{t('summary.open', { name: targetList.name })}</Link>
        </Button>
        {failed > 0 ? (
          <Button
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => saveFile(new Blob([buildErrorCsv(summary.errorRows)], { type: 'text/csv;charset=utf-8' }), ERROR_ROWS_FILENAME)}
          >
            <DownloadIcon aria-hidden="true" />
            {t('summary.downloadErrors')}
          </Button>
        ) : null}
        <Button variant="ghost" className="w-full sm:w-auto" onClick={onAnother}>
          {t('summary.another')}
        </Button>
      </div>
    </div>
  )
}
