import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { RelationActionResult } from '../relations-actions'
import { NAME_LIMIT, NOTE_LIMIT, TICKER_LIMIT, cut } from '../relations-model'
import type { CompanyParty, RelationReads } from '../types'

type Props = {
  company: CompanyParty | null
  reads: RelationReads
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (saved: { kind: 'updated'; company: CompanyParty } | { kind: 'unchanged' }) => void
  onCloseAutoFocus: (event: Event) => void
}

export function CompanyDialog({ company, open, onOpenChange, onCloseAutoFocus, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        {company ? <CompanyForm company={company} {...rest} onCancel={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function CompanyForm({ company, reads, onSaved, onCancel }: Pick<Props, 'reads' | 'onSaved'> & { company: CompanyParty; onCancel: () => void }) {
  const { t } = useTranslation('relations')
  const fetcher = useFetcher<RelationActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const [name, setName] = useState(company.name)
  const [tickerText, setTickerText] = useState(company.tickerText ?? '')
  const [note, setNote] = useState(company.note ?? '')
  const [used, setUsed] = useState<number | null>(null)
  const [nameError, setNameError] = useState(false)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const taken = result && !result.ok && result.nameTaken === true
  const alert = result && !result.ok && !result.nameTaken ? result.message : null

  useEffect(() => {
    let current = true
    reads.readParties().then(
      (data) => current && setUsed(data.companies.find((c) => c.id === company.id)?.relationCount ?? null),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [reads, company.id])

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok && result.intent === 'edit-company') onSaved({ kind: 'updated', company: result.company })
  })

  const clean = (s: string) => {
    const x = s.replaceAll('\r\n', '\n').trim()
    return x === '' ? null : x
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending || sending.current) return
    if (name.trim() === '') {
      setNameError(true)
      return
    }
    const body: Record<string, unknown> = {}
    if (name.trim() !== company.name) body.name = name
    if (clean(tickerText) !== company.tickerText) body.tickerText = clean(tickerText)
    if (clean(note) !== company.note) body.note = clean(note)
    if (Object.keys(body).length === 0) {
      onSaved({ kind: 'unchanged' })
      return
    }
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent: 'edit-company', companyId: company.id, payload: JSON.stringify(body) }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  const invalid = nameError || taken
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t('company.editTitle')}</DialogTitle>
        <DialogDescription className="sr-only">{t('dialog.description')}</DialogDescription>
      </DialogHeader>
      {alert ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="text-foreground">{alert}</AlertDescription>
        </Alert>
      ) : null}
      <Field data-invalid={invalid ? true : undefined}>
        <FieldLabel htmlFor="company-name">{t('company.name')}</FieldLabel>
        <Input
          id="company-name"
          autoComplete="off"
          autoFocus
          value={name}
          disabled={pending}
          onChange={(e) => {
            setName(cut(e.target.value, NAME_LIMIT))
            setNameError(false)
          }}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={invalid ? 'company-name-error' : undefined}
        />
        {taken ? <FieldError id="company-name-error">{t('company.nameTaken')}</FieldError> : nameError ? <FieldError id="company-name-error">{t('dialog.companyRequired')}</FieldError> : null}
      </Field>
      <Field>
        <FieldLabel htmlFor="company-ticker">{t('company.ticker')}</FieldLabel>
        <Input id="company-ticker" autoComplete="off" value={tickerText} disabled={pending} onChange={(e) => setTickerText(cut(e.target.value, TICKER_LIMIT))} />
      </Field>
      <Field>
        <FieldLabel htmlFor="company-note">{t('company.note')}</FieldLabel>
        <Textarea id="company-note" value={note} disabled={pending} onChange={(e) => setNote(cut(e.target.value, NOTE_LIMIT))} className="min-h-24 resize-y" />
        {used !== null ? <FieldDescription aria-live="polite">{t('company.used', { count: used })}</FieldDescription> : null}
      </Field>
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" aria-disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {t('dialog.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}
