import { CircleCheckIcon, Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StepIndicator, type WizardStep } from '@/features/imports/components/step-indicator'
import { loose } from '@/i18n/loose-t'
import { useProblemText } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'
import { addFiles, firstStatement, importForm, isCsv, reviewErrors, type ImportOptions, type ImportPreview, type ImportTotals } from '../financials-import-model'
import type { FinancialCurrency, Statement } from '../types'
import { FinancialsImportFiles } from './financials-import-files'
import { FinancialsImportReview } from './financials-import-review'

type Step = 'files' | 'review' | 'done'

/** The indicator is the stock import's, so its step names are too. */
const INDICATOR: Record<Step, WizardStep> = { files: 'file', review: 'review', done: 'done' }
type Busy = 'previewing' | 'importing' | null

export type ImportedResult = { totals: ImportTotals; statement: Statement | null }

type BodyProps = {
  api: ApiClient
  stock: { id: string; ticker: string; currency: FinancialCurrency }
  onClose: () => void
  onImported: (result: ImportedResult) => void
}

/** The text a failed call shows; a file-level problem names the file when the API's `detail` starts with its name. */
function useCallProblem(files: readonly File[]) {
  const problem = useProblemText()
  return (error: unknown): string => {
    const text = problem(error)
    if (error instanceof ApiError && (error.code === 'file_unreadable' || error.code === 'file_empty')) {
      const file = files.find((f) => (error.detail ?? '').startsWith(`${f.name}: `))
      if (file) return `${file.name}: ${text}`
    }
    return text
  }
}

/** Steps files -> review -> done. The chosen `File`s stay in state and both calls send those same objects. */
function ImportBody({ api, stock, onClose, onImported }: BodyProps) {
  const { t } = useTranslation(['financials', 'common', 'imports'])
  const lt = loose(t)
  const [step, setStep] = useState<Step>('files')
  const [files, setFiles] = useState<File[]>([])
  const [refused, setRefused] = useState(false)
  const [options, setOptions] = useState<ImportOptions>({ scale: '1000', currency: stock.currency, csv: {} })
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [failure, setFailure] = useState<unknown>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [result, setResult] = useState<ImportTotals | null>(null)
  const sending = useRef(false)
  const filesRef = useRef<HTMLInputElement>(null)
  const summaryRef = useRef<HTMLParagraphElement>(null)
  const doneRef = useRef<HTMLDivElement>(null)
  const callProblem = useCallProblem(files)
  const base = `/stocks/${encodeURIComponent(stock.id)}/financials/import`

  // Focus follows the step: Files at first and after Back, the summary after Preview, the result after Import.
  useEffect(() => {
    if (step === 'review') summaryRef.current?.focus()
    else if (step === 'done') doneRef.current?.focus()
    else filesRef.current?.focus()
  }, [step])

  const errors = preview ? reviewErrors(preview) : []

  function pick(picked: File[]) {
    const next = addFiles(files, picked)
    setFiles(next.files)
    setRefused(next.refused)
  }

  function remove(index: number) {
    setFiles(files.filter((_, i) => i !== index))
    // A CSV's choices follow its file, which now has a lower index.
    const csv: ImportOptions['csv'] = {}
    files.forEach((file, i) => {
      const choice = options.csv[i]
      if (i === index || !isCsv(file) || !choice) return
      csv[i > index ? i - 1 : i] = choice
    })
    setOptions({ ...options, csv })
    setRefused(false)
  }

  async function runPreview() {
    if (sending.current || files.length === 0) return
    sending.current = true
    setBusy('previewing')
    setFailure(null)
    try {
      const result = await api.post<ImportPreview>(`${base}/preview`, { body: importForm(files, options) })
      setPreview(result)
      setStep('review')
    } catch (error) {
      setFailure(error)
    } finally {
      sending.current = false
      setBusy(null)
    }
  }

  async function runImport() {
    if (sending.current || !preview || errors.length > 0) return
    sending.current = true
    setBusy('importing')
    setFailure(null)
    try {
      const totals = await api.post<ImportTotals>(base, { body: importForm(files, options) })
      setResult(totals)
      setStep('done')
      onImported({ totals, statement: firstStatement(preview) })
    } catch (error) {
      setFailure(error)
    } finally {
      sending.current = false
      setBusy(null)
    }
  }

  function another() {
    setFiles([])
    setPreview(null)
    setResult(null)
    setFailure(null)
    setRefused(false)
    setOptions({ scale: '1000', currency: stock.currency, csv: {} })
    setStep('files')
  }

  const blocked = errors.length > 0
  const spinner = <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
  return (
    <>
      <div aria-live="polite" className="sr-only">
        {busy === 'previewing' ? t('financials:import.actions.checking') : busy === 'importing' ? t('financials:import.actions.importing') : ''}
      </div>
      <StepIndicator current={INDICATOR[step]} />
      {step === 'files' ? (
        <FinancialsImportFiles api={api} files={files} refused={refused} options={options} onPick={pick} onRemove={remove} onOptions={setOptions} inputRef={filesRef} />
      ) : step === 'review' && preview ? (
        <FinancialsImportReview preview={preview} stock={stock.ticker} summaryRef={summaryRef} />
      ) : step === 'done' && result ? (
        <Alert ref={doneRef} role="status" tabIndex={-1} className="outline-none">
          <CircleCheckIcon aria-hidden="true" />
          <AlertTitle>
            {lt('import.toast.done', {
              periods: lt('import.toast.periods', { count: result.periodsAdded, n: result.periodsAdded.toLocaleString('en-US') }),
              values: lt('import.toast.values', { count: result.valuesAdded, n: result.valuesAdded.toLocaleString('en-US') }),
            })}
          </AlertTitle>
        </Alert>
      ) : null}
      {failure ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription>{callProblem(failure)}</AlertDescription>
        </Alert>
      ) : null}
      <DialogFooter>
        {step === 'done' ? (
          <>
            <Button type="button" variant="outline" onClick={another}>
              {t('imports:summary.another')}
            </Button>
            <Button type="button" onClick={onClose}>
              {t('imports:headings.done')}
            </Button>
          </>
        ) : (
          <>
            {step === 'review' ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFailure(null)
                  setStep('files')
                }}
              >
                {t('financials:import.actions.back')}
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common:cancel')}
            </Button>
            {step === 'files' ? (
              <Button type="button" aria-disabled={busy !== null || files.length === 0} onClick={() => void runPreview()}>
                {busy === 'previewing' ? spinner : null}
                {t('financials:import.actions.preview')}
              </Button>
            ) : (
              <>
                <Button type="button" aria-disabled={blocked || busy !== null} aria-describedby={blocked ? 'fin-import-blocked' : undefined} onClick={() => void runImport()}>
                  {busy === 'importing' ? spinner : null}
                  {t('financials:import.actions.import')}
                </Button>
                {blocked ? (
                  <span id="fin-import-blocked" className="sr-only">
                    {t('financials:import.actions.fixErrors')}
                  </span>
                ) : null}
              </>
            )}
          </>
        )}
      </DialogFooter>
      {step === 'review' && blocked ? <p className="text-end text-xs text-muted-foreground">{t('financials:import.actions.fixErrors')}</p> : null}
    </>
  )
}

type DialogProps = {
  api: ApiClient
  stock: { id: string; ticker: string; currency: FinancialCurrency }
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: (result: ImportedResult) => void
  /** The opener, which takes focus back on Cancel and Escape (not after an import: the card heading does). */
  returnFocusTo?: React.RefObject<HTMLElement | null>
}

/** Import financials: files, review, done. The body mounts with the dialog, so every opening starts clean. */
export function FinancialsImportDialog({ api, stock, open, onOpenChange, onImported, returnFocusTo }: DialogProps) {
  const { t } = useTranslation('financials')
  const imported = useRef(false)
  useEffect(() => {
    if (open) imported.current = false
  }, [open])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90svh] overflow-y-auto sm:max-w-2xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          document.getElementById('fin-import-files')?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (!imported.current) returnFocusTo?.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('import.title')}</DialogTitle>
          <DialogDescription className="sr-only">{t('import.description')}</DialogDescription>
        </DialogHeader>
        <ImportBody
          api={api}
          stock={stock}
          onClose={() => onOpenChange(false)}
          onImported={(result) => {
            imported.current = true
            onImported(result)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
