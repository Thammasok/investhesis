import type { TFunction } from 'i18next'
import { CheckIcon, EqualIcon, HelpCircleIcon, InfoIcon, Loader2Icon, PlusIcon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { serverMessageText } from '@/i18n/messages'
import { ApiError } from '@/lib/api-client'
import type { RelationActionResult } from '../relations-actions'
import type { PastePreview, PreviewEntry, RelationReads, SavedStock } from '../types'

export type PasteSaved = { added: number; companiesCreated: number; watchPointsAdded: number; skipped: number }

type Props = {
  stock: { id: string; ticker: string }
  reads: RelationReads
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (saved: PasteSaved) => void
  onCloseAutoFocus: (event: Event) => void
}

export function PasteDialog({ open, onOpenChange, onCloseAutoFocus, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[100dvh] flex-col sm:max-h-[90vh] sm:max-w-2xl" onCloseAutoFocus={onCloseAutoFocus}>
        <PasteFlow {...rest} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

type Row = { include: boolean; pick: string; tier2: string[] }
const SECTIONS = ['suppliers', 'tier2', 'customers', 'channel', 'competitors'] as const
const kb = (bytes: number) => (bytes / 1024).toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 })

const initialRow = (e: PreviewEntry): Row => ({
  include: e.outcome === 'stock' || e.outcome === 'company' || e.outcome === 'new',
  pick: 'auto',
  tier2: e.tier2Guess ?? [],
})

function PasteFlow({ stock, reads, onSaved, onCancel }: Omit<Props, 'open' | 'onOpenChange' | 'onCloseAutoFocus'> & { onCancel: () => void }) {
  const { t } = useTranslation(['relations', 'common'])
  const [step, setStep] = useState<1 | 2>(1)
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [preview, setPreview] = useState<PastePreview | null>(null)
  const [rows, setRows] = useState<Record<number, Row>>({})
  const [watchAll, setWatchAll] = useState(true)
  const [stocks, setStocks] = useState<SavedStock[]>([])
  const boxRef = useRef<HTMLTextAreaElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const fetcher = useFetcher<RelationActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const saving = fetcher.state !== 'idle'
  const result = fetcher.data
  const failure = result && !result.ok ? result.message : null
  const bytes = useMemo(() => new TextEncoder().encode(text).length, [text])

  useEffect(() => {
    titleRef.current?.focus()
  }, [step])

  // The box is disabled while the preview runs, so it takes focus back once the answer is in.
  useEffect(() => {
    if (problem && !previewing) boxRef.current?.focus()
  }, [problem, previewing])

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok && result.intent === 'paste-relations') onSaved(result)
  })

  const runPreview = async () => {
    if (previewing) return
    if (text.trim() === '') {
      setProblem(t('relations:paste.empty'))
      return
    }
    setPreviewing(true)
    setProblem(null)
    try {
      const data = await reads.previewPaste(stock.id, text)
      const init: Record<number, Row> = {}
      for (const e of data.entries) init[e.index] = initialRow(e)
      setRows(init)
      setPreview(data)
      setWatchAll(data.watchPoints.length > 0)
      setStep(2)
      void reads.readParties().then((d) => setStocks(d.stocks), () => undefined)
    } catch (error) {
      setProblem(problemText(error, t))
    } finally {
      setPreviewing(false)
    }
  }

  const entries = preview?.entries ?? []
  const setRow = (index: number, patch: Partial<Row>) => setRows((r) => ({ ...r, [index]: { ...(r[index] as Row), ...patch } }))

  // A supplier of this paste can be picked for a tier-2 entry only while its own row is ticked.
  const optionKeys = (preview?.suppliers ?? []).filter((s) => {
    if (!s.key.startsWith('entry:')) return true
    const row = rows[Number(s.key.slice(6))]
    return row?.include === true
  })

  const written = (e: PreviewEntry): number => {
    const row = rows[e.index]
    if (!row?.include || e.outcome === 'exists' || e.outcome === 'error') return 0
    if (e.section === 'tier2') return row.tier2.filter((k) => optionKeys.some((o) => o.key === k)).length
    if (e.outcome === 'ambiguous') return row.pick === 'auto' ? 0 : 1
    return 1
  }
  const relationCount = entries.reduce((n, e) => n + written(e), 0)
  const watchCount = watchAll ? (preview?.watchPoints.length ?? 0) : 0
  const disabledSave = relationCount === 0 && watchCount === 0

  const save = () => {
    // Only a save on its way blocks another: after an answer the page re-reads, and a Try again pressed then must count.
    if (fetcher.state === 'submitting' || sending.current || disabledSave) return
    const choices = entries
      .filter((e) => written(e) > 0)
      .map((e) => {
        const row = rows[e.index] as Row
        const match = row.pick === 'new' ? { match: { newCompany: { name: e.name, ...(e.tickerText ? { tickerText: e.tickerText } : {}) } } } : row.pick !== 'auto' ? { match: { stockId: row.pick } } : {}
        const tier2 = e.section === 'tier2' ? { tier2Customers: row.tier2.filter((k) => optionKeys.some((o) => o.key === k)) } : {}
        return { index: e.index, include: true, ...match, ...tier2 }
      })
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent: 'paste-relations', payload: JSON.stringify({ text, choices, includeWatchPoints: watchAll }) }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  if (step === 1) {
    return (
      <>
        <DialogHeader>
          <DialogTitle ref={titleRef} tabIndex={-1}>
            {t('relations:paste.title')}
          </DialogTitle>
          <DialogDescription>{t('relations:paste.description')}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          <Collapsible>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="link" size="sm" className="h-auto p-0">
                {t('relations:paste.showFormat')}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-2">
              <pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs">{t('relations:paste.format')}</pre>
              <p className="text-xs text-muted-foreground">{t('relations:paste.formatHelp')}</p>
            </CollapsibleContent>
          </Collapsible>
          <Field data-invalid={problem ? true : undefined}>
            <FieldLabel htmlFor="paste-text">{t('relations:paste.label')}</FieldLabel>
            <Textarea
              id="paste-text"
              ref={boxRef}
              autoFocus
              spellCheck={false}
              value={text}
              disabled={previewing}
              onChange={(e) => {
                setText(e.target.value)
                setProblem(null)
              }}
              className="min-h-48 font-mono text-sm"
              aria-invalid={problem ? true : undefined}
              aria-describedby={`paste-counter${problem ? ' paste-problem' : ''}`}
            />
            <p id="paste-counter" className="text-right text-xs tabular-nums text-muted-foreground">
              {t('relations:paste.counter', { size: kb(bytes) })}
            </p>
          </Field>
          {problem ? (
            <Alert variant="destructive" id="paste-problem">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertDescription className="text-foreground">{problem}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('relations:paste.cancel')}
          </Button>
          <Button type="button" aria-disabled={previewing} onClick={() => void runPreview()}>
            {previewing ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {t('relations:paste.preview')}
          </Button>
        </DialogFooter>
      </>
    )
  }

  const count = (...outcomes: PreviewEntry['outcome'][]) => entries.filter((e) => outcomes.includes(e.outcome)).length
  const focal = preview?.focalMismatch ? t('relations:paste.focalMismatch', { focal: '', ticker: stock.ticker }) : null
  return (
    <>
      <DialogHeader>
        <DialogTitle ref={titleRef} tabIndex={-1}>
          {t('relations:paste.stepTitle', { count: entries.length })}
        </DialogTitle>
        <DialogDescription className="tabular-nums">
          {t('relations:paste.summary', {
            matches: count('stock', 'company'),
            news: count('new', 'ambiguous'),
            exists: count('exists'),
            errors: count('error'),
          })}
        </DialogDescription>
      </DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 max-h-[55dvh]">
        {focal ? (
          <Alert role="status">
            <InfoIcon aria-hidden="true" />
            <AlertDescription>{focal}</AlertDescription>
          </Alert>
        ) : null}
        {preview && preview.ignored.length > 0 ? (
          <Alert role="status">
            <InfoIcon aria-hidden="true" />
            <AlertDescription>{t('relations:paste.ignored', { keys: preview.ignored.join(', ') })}</AlertDescription>
          </Alert>
        ) : null}
        {SECTIONS.map((section) => {
          const list = entries.filter((e) => e.section === section)
          if (list.length === 0) return null
          return (
            <section key={section} aria-labelledby={`paste-${section}`} className="space-y-2">
              <h3 id={`paste-${section}`} className="text-sm font-medium">
                {t(`relations:paste.section.${section}`)} <span className="font-normal text-muted-foreground tabular-nums">· {list.length}</span>
              </h3>
              {list.map((e) => (
                <EntryRow
                  key={e.index}
                  entry={e}
                  row={rows[e.index] as Row}
                  suppliers={optionKeys}
                  stocks={stocks}
                  onChange={(patch) => setRow(e.index, patch)}
                />
              ))}
            </section>
          )
        })}
        {preview && preview.watchPoints.length > 0 ? (
          <section aria-labelledby="paste-watch" className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="paste-watch" className="text-sm font-medium">
                {t('relations:paste.watchTitle')} <span className="font-normal text-muted-foreground tabular-nums">· {preview.watchPoints.length}</span>
              </h3>
              <Label className="leading-normal font-normal">
                <Checkbox checked={watchAll} onCheckedChange={(v) => setWatchAll(v === true)} />
                {t('relations:paste.watchAll', { count: preview.watchPoints.length })}
              </Label>
            </div>
            <ol className="list-decimal space-y-1 pl-6 text-sm marker:text-muted-foreground">
              {preview.watchPoints.map((p, i) => (
                <li key={i} className="break-words whitespace-pre-line">
                  {p}
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {preview && preview.problems.length > 0 ? (
          <ul className="space-y-1 text-xs text-muted-foreground">
            {preview.problems.map((p, i) => (
              <li key={i}>{t('relations:paste.problem', { path: p.path, message: serverMessageText(p.message, t as never) })}</li>
            ))}
          </ul>
        ) : null}
      </div>
      {failure ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-foreground">
            <span>{t('relations:paste.saveFailed', { reason: failure })}</span>
            <Button type="button" variant="outline" size="sm" onClick={save}>
              {t('relations:paste.tryAgain')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={saving}>
          {t('relations:paste.back')}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('relations:paste.cancel')}
        </Button>
        <Button type="button" aria-disabled={saving || disabledSave} onClick={save}>
          {saving ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {t('relations:paste.save', { count: relationCount })}
          {watchCount > 0 ? ` ${t('relations:paste.andWatch', { count: watchCount })}` : ''}
        </Button>
      </DialogFooter>
    </>
  )
}

function problemText(error: unknown, t: TFunction<['relations', 'common']>): string {
  if (error instanceof ApiError) {
    const body = (error.body ?? {}) as { line?: unknown; column?: unknown }
    if (error.code === 'paste_invalid_json' && typeof body.line === 'number' && typeof body.column === 'number') {
      return t('relations:paste.invalidJson', { line: body.line, column: body.column })
    }
    if (error.code === 'paste_not_object' || error.code === 'paste_invalid_json') return t('relations:paste.notObject')
    if (error.code === 'paste_too_large' || error.status === 413) return t('relations:paste.tooLarge')
    if (error.code === 'paste_too_many_entries') return t('relations:paste.tooMany')
  }
  return t('relations:paste.previewFailed')
}

const ICON = { stock: CheckIcon, company: CheckIcon, new: PlusIcon, ambiguous: HelpCircleIcon, exists: EqualIcon, error: TriangleAlertIcon } as const

function EntryRow({
  entry,
  row,
  suppliers,
  stocks,
  onChange,
}: {
  entry: PreviewEntry
  row: Row
  suppliers: { key: string; name: string }[]
  stocks: SavedStock[]
  onChange: (patch: Partial<Row>) => void
}) {
  const { t } = useTranslation('relations')
  const Icon = ICON[entry.outcome]
  const fixed = entry.outcome === 'exists' || entry.outcome === 'error'
  const labelId = `paste-entry-${entry.index}`
  const matched = entry.match ? `${entry.match.type === 'stock' ? `${entry.match.market} · ${entry.match.ticker}` : entry.match.name}` : ''
  const candidates = (entry.candidates ?? []).flatMap((c) => (c.type === 'stock' ? [{ id: c.id, market: c.market, ticker: c.ticker, name: c.name }] : []))
  const pickable = entry.outcome === 'ambiguous' ? candidates : stocks.map(({ id, market, ticker, name }) => ({ id, market, ticker, name }))
  const needsTier2 = entry.section === 'tier2' && row.include && row.tier2.filter((k) => suppliers.some((s) => s.key === k)).length === 0

  return (
    <div role="group" aria-labelledby={labelId} className="space-y-2 rounded-md border p-3">
      <div className="flex items-start gap-3">
        <Checkbox
          aria-label={t('paste.include', { name: entry.name })}
          checked={row.include}
          disabled={fixed || (entry.outcome === 'ambiguous' && row.pick === 'auto')}
          onCheckedChange={(v) => onChange({ include: v === true })}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p id={labelId} className="font-medium break-words">
            {entry.name}
            {entry.tickerText ? <span className="ml-2 text-sm font-normal text-muted-foreground">{entry.tickerText}</span> : null}
          </p>
          <p className="flex items-center gap-1 text-sm">
            <Icon className={entry.outcome === 'error' ? 'size-4 text-destructive' : 'size-4'} aria-hidden="true" />
            <span className="text-foreground">
              {t(`paste.outcome.${entry.outcome}`)}
              {entry.outcome === 'error' && entry.errors?.[0] ? `: ${serverMessageText(entry.errors[0].message, t as never)}` : ''}
            </span>
          </p>
        </div>
        {!fixed && entry.section !== 'tier2' ? (
          <Select value={row.pick} onValueChange={(v) => onChange({ pick: v, include: v !== 'auto' ? true : row.include })}>
            <SelectTrigger size="sm" className="w-full sm:w-64" aria-label={t('paste.match', { name: entry.name })} aria-invalid={entry.outcome === 'ambiguous' && row.pick === 'auto' ? true : undefined}>
              <SelectValue placeholder={t('paste.pick')} />
            </SelectTrigger>
            <SelectContent>
              {entry.outcome !== 'ambiguous' ? <SelectItem value="auto">{t('paste.matchAuto', { what: entry.outcome === 'new' ? t('paste.matchNew') : matched })}</SelectItem> : null}
              <SelectItem value="new">{t('paste.matchNew')}</SelectItem>
              {pickable.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.market} · {p.ticker} {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>
      {entry.section === 'tier2' && !fixed ? (
        <fieldset className="space-y-1 pl-8">
          <legend className="text-sm text-muted-foreground">{t('paste.supplies')}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {suppliers.map((s) => (
              <Label key={s.key} className="leading-normal font-normal">
                <Checkbox
                  checked={row.tier2.includes(s.key)}
                  onCheckedChange={(v) => onChange({ tier2: v === true ? [...row.tier2, s.key] : row.tier2.filter((k) => k !== s.key) })}
                />
                {s.name}
              </Label>
            ))}
          </div>
          {needsTier2 ? <p className="text-sm text-foreground">{t('paste.needSupplier')}</p> : null}
        </fieldset>
      ) : null}
    </div>
  )
}

