import { DownloadIcon, FileTextIcon, Loader2Icon, XIcon } from 'lucide-react'
import { useEffect, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { STATEMENTS, FREQUENCIES, FINANCIAL_CURRENCIES } from '@investhesis/domain'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { loose } from '@/i18n/loose-t'
import type { ApiClient } from '@/lib/api-client'
import { saveFile } from '@/lib/save-file'
import { guessStatement, IMPORT_SCALES, isCsv, statementOfJson, type CsvChoice, type ImportOptions, type ImportScale } from '../financials-import-model'
import type { FinancialCurrency, Frequency, Statement } from '../types'

/** The text of a file; `Blob.text` is missing in some runtimes, so fall back to a reader. */
function readText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

/** The statement each chosen JSON file names, read once per file; CSVs and unreadable files have none. */
function useJsonStatements(files: readonly File[]): ReadonlyMap<File, Statement | null> {
  const [found, setFound] = useState<ReadonlyMap<File, Statement | null>>(new Map())
  useEffect(() => {
    let live = true
    for (const file of files) {
      if (isCsv(file) || found.has(file)) continue
      readText(file).then(
        (text) => live && setFound((prev) => new Map(prev).set(file, statementOfJson(text))),
        () => live && setFound((prev) => new Map(prev).set(file, null)),
      )
    }
    return () => {
      live = false
    }
  }, [files, found])
  return found
}

const TEMPLATE_FORMATS = ['json', 'csv'] as const

/** Template downloads need the bearer token, so they go through the api client and `saveFile`, not a link. */
function Templates({ api }: { api: ApiClient }) {
  const { t } = useTranslation('financials')
  const lt = loose(t)
  const [statement, setStatement] = useState<Statement>('income')
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  async function download(format: string) {
    if (busy) return
    setBusy(format)
    setFailed(false)
    try {
      const file = await api.download(`/financials/template.${format}?statement=${statement}`)
      saveFile(file.blob, file.filename)
    } catch {
      setFailed(true)
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{t('import.templates.label')}</span>
        <Select value={statement} onValueChange={(value) => setStatement(value as Statement)}>
          <SelectTrigger size="sm" aria-label={t('import.templates.statement')} className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATEMENTS.map((s) => (
              <SelectItem key={s} value={s}>
                {lt(`statements.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {TEMPLATE_FORMATS.map((format) => (
          <Button key={format} type="button" variant="outline" size="sm" aria-disabled={busy !== null} onClick={() => void download(format)} aria-label={t('import.templates.download', { format: format.toUpperCase() })}>
            {busy === format ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <DownloadIcon aria-hidden="true" />}
            {lt(`import.templates.${format}`)}
          </Button>
        ))}
      </div>
      {failed ? (
        <Alert variant="destructive">
          <AlertDescription>{t('import.templates.failed')}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}

type CsvRowProps = { file: File; index: number; choice: CsvChoice; onChange: (choice: CsvChoice) => void }

function CsvRow({ file, index, choice, onChange }: CsvRowProps) {
  const { t } = useTranslation('financials')
  const lt = loose(t)
  const frequencyId = `fin-import-freq-${index}`
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border p-2">
      <span className="break-all text-sm font-medium">{t('import.csv.title', { name: file.name })}</span>
      <Select value={choice.statement} onValueChange={(value) => onChange({ ...choice, statement: value as Statement })}>
        <SelectTrigger size="sm" aria-label={t('import.csv.statement', { name: file.name })} className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {STATEMENTS.map((s) => (
            <SelectItem key={s} value={s}>
              {lt(`statements.${s}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <RadioGroup aria-label={t('import.csv.frequency', { name: file.name })} orientation="horizontal" className="flex gap-3" value={choice.frequency} onValueChange={(value) => onChange({ ...choice, frequency: value as Frequency })}>
        {FREQUENCIES.map((f) => (
          <div key={f} className="flex items-center gap-1.5">
            <RadioGroupItem id={`${frequencyId}-${f}`} value={f} />
            <Label htmlFor={`${frequencyId}-${f}`}>{lt(`frequencies.${f}`)}</Label>
          </div>
        ))}
      </RadioGroup>
    </div>
  )
}

type FilesStepProps = {
  api: ApiClient
  files: readonly File[]
  refused: boolean
  options: ImportOptions
  onPick: (picked: File[]) => void
  onRemove: (index: number) => void
  onOptions: (options: ImportOptions) => void
  inputRef: Ref<HTMLInputElement>
}

/** Step 1: the files, the options a CSV needs, and the template downloads. */
export function FinancialsImportFiles({ api, files, refused, options, onPick, onRemove, onOptions, inputRef }: FilesStepProps) {
  const { t } = useTranslation('financials')
  const lt = loose(t)
  const statements = useJsonStatements(files)
  const hasCsv = files.some(isCsv)
  const radio = (id: string) => `fin-import-${id}`
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="fin-import-files" className="font-medium">
          {t('import.files.label')}
        </Label>
        <input
          ref={inputRef}
          id="fin-import-files"
          type="file"
          multiple
          accept=".json,.csv,application/json,text/csv"
          aria-describedby="fin-import-hint"
          className="block w-full text-sm file:me-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm"
          onChange={(event) => {
            const picked = [...(event.target.files ?? [])]
            // Reset so choosing the same file again fires another change.
            event.target.value = ''
            if (picked.length > 0) onPick(picked)
          }}
        />
        <p id="fin-import-hint" className="text-xs text-muted-foreground">
          {t('import.files.hint')}
        </p>
        <p role="status" className="text-sm font-medium">
          {refused ? t('import.files.max') : ''}
        </p>
        {files.length > 0 ? (
          <ul aria-label={t('import.files.list')} className="space-y-1">
            {files.map((file, index) => {
              const statement = isCsv(file) ? null : statements.get(file)
              return (
                <li key={`${index}-${file.name}`} className="flex items-center gap-2 text-sm">
                  <FileTextIcon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="break-all">{file.name}</span>
                  {statement ? <span className="text-muted-foreground">{lt(`statements.${statement}`)}</span> : null}
                  <Button type="button" variant="ghost" size="icon-sm" className="ms-auto" aria-label={t('import.files.remove', { name: file.name })} onClick={() => onRemove(index)}>
                    <XIcon aria-hidden="true" />
                  </Button>
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
      <Templates api={api} />
      {hasCsv ? (
        <div className="space-y-2">
          {files.map((file, index) =>
            isCsv(file) ? (
              <CsvRow
                key={`${index}-${file.name}`}
                file={file}
                index={index}
                choice={options.csv[index] ?? { statement: guessStatement(file.name), frequency: 'annual' }}
                onChange={(choice) => onOptions({ ...options, csv: { ...options.csv, [index]: choice } })}
              />
            ) : null,
          )}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">{t('import.units.legend')}</legend>
          <RadioGroup className="flex gap-3" orientation="horizontal" value={options.scale} onValueChange={(value) => onOptions({ ...options, scale: value as ImportScale })}>
            {IMPORT_SCALES.map((s) => (
              <div key={s} className="flex items-center gap-1.5">
                <RadioGroupItem id={radio(`scale-${s}`)} value={s} />
                <Label htmlFor={radio(`scale-${s}`)}>{lt(`import.units.${s}`)}</Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">{t('import.currency.legend')}</legend>
          <RadioGroup className="flex gap-3" orientation="horizontal" value={options.currency} onValueChange={(value) => onOptions({ ...options, currency: value as FinancialCurrency })}>
            {FINANCIAL_CURRENCIES.map((c) => (
              <div key={c} className="flex items-center gap-1.5">
                <RadioGroupItem id={radio(`currency-${c}`)} value={c} />
                <Label htmlFor={radio(`currency-${c}`)}>{c}</Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
      </div>
      <p className="text-xs text-muted-foreground">{t('import.units.hint')}</p>
    </div>
  )
}
