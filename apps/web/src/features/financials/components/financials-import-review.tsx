import { ChevronRightIcon, TriangleAlertIcon } from 'lucide-react'
import { useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { loose } from '@/i18n/loose-t'
import { groupChanges, ISSUES_SHOWN, reviewErrors, type FileReport, type ImportPreview, type ImportTotals } from '../financials-import-model'
import { issueMessage } from '../financials-import-issue'

type Lt = ReturnType<typeof loose>

const number = (n: number) => n.toLocaleString('en-US')

function totalsLine(lt: Lt, totals: ImportTotals): string {
  return lt('import.review.totals', {
    periods: lt('import.review.periods', { count: totals.periodsAdded, n: number(totals.periodsAdded) }),
    values: lt('import.review.values', { count: totals.valuesAdded, n: number(totals.valuesAdded) }),
    changed: lt('import.review.changed', { count: totals.valuesChanged, n: number(totals.valuesChanged) }),
    items: lt('import.review.items', { count: totals.itemsAdded, n: number(totals.itemsAdded) }),
  })
}

function FileBlock({ file, defaultOpen }: { file: FileReport; defaultOpen: boolean }) {
  const { t } = useTranslation('financials')
  const lt = loose(t)
  const [open, setOpen] = useState(defaultOpen)
  const title = file.statement ? lt('import.review.file', { statement: lt(`statements.${file.statement}`), name: file.name }) : lt('import.review.fileUnknown', { name: file.name })
  const groups = groupChanges(file.valuesChanged)
  const line = lt('import.review.fileLine', {
    periods: lt('import.review.periods', { count: file.periodsAdded, n: number(file.periodsAdded) }),
    values: lt('import.review.values', { count: file.valuesAdded, n: number(file.valuesAdded) }),
    changed: lt('import.review.changed', { count: file.valuesChangedCount, n: number(file.valuesChangedCount) }),
  })
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border">
      <CollapsibleTrigger className="flex w-full items-center gap-2 p-2 text-start text-sm font-medium">
        <ChevronRightIcon className="size-4 shrink-0 transition-transform data-[state=open]:rotate-90 rtl:rotate-180 motion-reduce:transition-none" data-state={open ? 'open' : 'closed'} aria-hidden="true" />
        <span className="break-all">{title}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 px-3 pb-3 text-sm">
        <p>
          {line}
          {file.ttmReplaced > 0 ? ` · ${lt('import.review.ttmReplaced', { count: file.ttmReplaced, n: number(file.ttmReplaced) })}` : ''}
        </p>
        {groups.length > 0 ? (
          <section aria-label={t('import.review.changes')} className="space-y-2">
            <h4 className="font-medium">{t('import.review.changes')}</h4>
            {groups.map((group) => (
              <div key={group.id}>
                <p className="font-medium">
                  {lt('import.review.changeGroup', {
                    statement: file.statement ? lt(`statementsShort.${file.statement}`) : '',
                    frequency: lt(`frequencies.${group.frequency}`),
                    period: group.period === 'TTM' ? t('table.ttm') : group.period,
                  })}
                </p>
                <ul className="tabular-nums">
                  {group.changes.map((change) => (
                    <li key={change.key} className="flex flex-wrap justify-between gap-x-3">
                      <span>{change.label}</span>
                      <span>
                        {change.from}
                        <span aria-hidden="true"> → </span>
                        <span className="sr-only">{lt('import.review.changeSr', { from: change.from, to: change.to })}</span>
                        <span aria-hidden="true">{change.to}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {file.valuesChangedCount > file.valuesChanged.length ? <p>{lt('import.review.changesMore', { n: number(file.valuesChangedCount - file.valuesChanged.length) })}</p> : null}
          </section>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  )
}

type ReviewProps = { preview: ImportPreview; stock: string; summaryRef: Ref<HTMLParagraphElement> }

/** Step 2: totals, a block per file, the errors first, changed values and collapsed warnings. */
export function FinancialsImportReview({ preview, stock, summaryRef }: ReviewProps) {
  const { t } = useTranslation('financials')
  const lt = loose(t)
  const [warningsOpen, setWarningsOpen] = useState(false)
  const errors = reviewErrors(preview)
  const warnings = preview.files.flatMap((f) => f.warnings.map((issue) => ({ file: f.name, issue })))
  return (
    <div className="space-y-3">
      <p ref={summaryRef} tabIndex={-1} role="status" className="text-sm font-medium outline-none">
        {totalsLine(lt, preview.totals)}
      </p>
      {errors.length > 0 ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription>
            <h3 className="font-medium text-foreground">{t('import.review.errors')}</h3>
            <ul className="list-disc ps-5 text-foreground">
              {errors.slice(0, ISSUES_SHOWN).map(({ file, issue }, i) => {
                const message = issueMessage(t, issue, stock)
                return <li key={i}>{file ? lt('import.review.errorLine', { file, message }) : lt('import.review.errorLineBare', { message })}</li>
              })}
            </ul>
            {errors.length > ISSUES_SHOWN ? <p className="text-foreground">{lt('import.review.more', { n: number(errors.length - ISSUES_SHOWN) })}</p> : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {preview.files.map((file, i) => (
        <FileBlock key={`${i}-${file.name}`} file={file} defaultOpen={i === 0} />
      ))}
      {warnings.length > 0 ? (
        <Collapsible open={warningsOpen} onOpenChange={setWarningsOpen} className="text-sm">
          <p>
            {t('import.review.warnings', { count: warnings.length })}{' '}
            <CollapsibleTrigger className="underline underline-offset-2">{warningsOpen ? t('import.review.hideWarnings') : t('import.review.showWarnings')}</CollapsibleTrigger>
          </p>
          <CollapsibleContent>
            <ul className="list-disc ps-5">
              {warnings.slice(0, ISSUES_SHOWN).map(({ file, issue }, i) => (
                <li key={i}>{lt('import.review.errorLine', { file, message: issueMessage(t, issue, stock) })}</li>
              ))}
            </ul>
            {warnings.length > ISSUES_SHOWN ? <p>{lt('import.review.more', { n: number(warnings.length - ISSUES_SHOWN) })}</p> : null}
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  )
}
