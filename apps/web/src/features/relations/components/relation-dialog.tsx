import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { CRITICALITIES, SEGMENTS } from '@investhesis/domain'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet, FieldTitle } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { useFetcher } from 'react-router'
import type { RelationActionResult } from '../relations-actions'
import {
  NOTE_LIMIT,
  ROLE_LIMIT,
  TICKER_LIMIT,
  createBody,
  cut,
  patchBody,
  valuesOfRelation,
  type PartyChoice,
  type RelationValues,
  type StockKind,
} from '../relations-model'
import type { Criticality, Party, Relation, RelationReads, Segment } from '../types'
import { PartyCombobox } from './party-combobox'
import type { MenuEntry } from './relation-menu'

export type RelationSaved =
  | { kind: 'added'; relation: Relation; party: PartyChoice | null }
  | { kind: 'updated'; relation: Relation }
  | { kind: 'unchanged' }

export type RelationDialogTarget =
  | { mode: 'add' }
  | { mode: 'add-supplier'; customer: Party }
  | { mode: 'edit'; entry: MenuEntry }

type Props = {
  target: RelationDialogTarget
  stock: { id: string; ticker: string }
  reads: RelationReads
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (saved: RelationSaved) => void
  /** The pair already exists: the page closes this dialog and opens the edit dialog of that relation. */
  onEditExisting: (relationId: string) => void
  onCloseAutoFocus: (event: Event) => void
}

const NONE = '__none__'

export function RelationDialog({ open, onOpenChange, onCloseAutoFocus, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
        <RelationForm key={rest.target.mode === 'edit' ? rest.target.entry.relation.id : rest.target.mode} {...rest} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function Counter({ id, value, max }: { id: string; value: string; max: number }) {
  const n = [...value].length
  return (
    <p id={id} aria-live="off" className={cn('text-right text-xs tabular-nums text-muted-foreground', n > max && 'font-medium text-foreground')}>
      {n.toLocaleString('en-US')} / {max.toLocaleString('en-US')}
    </p>
  )
}

function RelationForm({ target, stock, reads, onSaved, onEditExisting, onCancel }: Omit<Props, 'open' | 'onOpenChange' | 'onCloseAutoFocus'> & { onCancel: () => void }) {
  const { t } = useTranslation('relations')
  const fetcher = useFetcher<RelationActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const edit = target.mode === 'edit' ? target.entry : null
  const original = edit?.relation
  const [values, setValues] = useState<RelationValues>(() => ({
    kind: 'supplier',
    party: null,
    tickerText: '',
    ...(original ? valuesOfRelation(original) : { role: '', criticality: '' as const, segment: '' as const, note: '' }),
  }))
  const [partyError, setPartyError] = useState(false)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const serverErrors: Partial<Record<string, string>> = {}
  if (result && !result.ok) for (const e of result.errors ?? []) serverErrors[e.field] ??= e.message
  const alert = result && !result.ok && !result.errors && !result.exists ? result.message : null
  const exists = result && !result.ok ? result.exists : undefined

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (!result.ok) return
    if (result.intent === 'add-relation') onSaved({ kind: 'added', relation: result.relation, party: values.party })
    else if (result.intent === 'edit-relation') onSaved({ kind: 'updated', relation: result.relation })
  })

  const set = <K extends keyof RelationValues>(key: K, value: RelationValues[K]) => setValues((v) => ({ ...v, [key]: value }))

  const send = (intent: string, body: unknown, relationId = '') => {
    sending.current = true
    void Promise.resolve(fetcher.submit({ intent, relationId, payload: JSON.stringify(body) }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  const submit = () => {
    if (pending || sending.current) return
    if (original) {
      const body = patchBody(original, values)
      if (Object.keys(body).length === 0) onSaved({ kind: 'unchanged' })
      else send('edit-relation', body, original.id)
      return
    }
    if (!values.party) {
      setPartyError(true)
      return
    }
    const withParty = { ...values, party: values.party }
    if (target.mode === 'add-supplier') {
      const to = target.customer.type === 'stock' ? { stockId: target.customer.id } : { companyId: target.customer.id }
      const other = createBody(stock.id, { ...withParty, kind: 'supplier' })
      send('add-relation', { ...other, to })
    } else send('add-relation', createBody(stock.id, withParty))
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submit()
  }

  const fixedSupplier = target.mode === 'add-supplier'
  const kind: StockKind = fixedSupplier ? 'supplier' : edit ? (edit.role === 'customer' ? 'customer' : edit.relation.kind === 'competes' ? 'competitor' : 'supplier') : values.kind
  const supplies = kind !== 'competitor'
  const title = edit ? t('dialog.editTitle') : fixedSupplier ? t('dialog.addSupplierTitle', { name: target.customer.name }) : t('dialog.addTitle')
  const roleName = kind === 'customer' ? stock.ticker : edit ? edit.party.name : values.party?.name
  const roleLabel = roleName ? t('dialog.roleNamed', { name: roleName }) : t('dialog.roleGeneric')
  const sentence = edit
    ? edit.relation.kind === 'competes'
      ? t('dialog.sentenceCompetes', { a: edit.party.name, b: edit.other })
      : edit.role === 'supplier' || edit.role === 'tier2'
        ? t('dialog.sentenceSupplies', { from: edit.party.name, to: edit.other })
        : t('dialog.sentenceSupplies', { from: edit.other, to: edit.party.name })
    : null
  const exclude = fixedSupplier ? [target.customer.id, stock.id] : [stock.id]

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className={sentence ? undefined : 'sr-only'}>{sentence ?? t('dialog.description')}</DialogDescription>
      </DialogHeader>
      {exists ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-foreground">{t('dialog.exists')}</span>
            <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => onEditExisting(exists.relationId)}>
              {t('dialog.editIt')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {alert ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="text-foreground">{alert}</AlertDescription>
        </Alert>
      ) : null}

      {!edit && !fixedSupplier ? (
        <FieldSet>
          <FieldLegend variant="label" id="relation-kind-legend">
            {t('dialog.kind')}
          </FieldLegend>
          <RadioGroup value={values.kind} onValueChange={(next) => set('kind', next as StockKind)} aria-labelledby="relation-kind-legend" disabled={pending} className="grid gap-2 sm:grid-cols-3">
            {(['supplier', 'customer', 'competitor'] as const).map((k, i) => (
              // Choice card: the whole card is the label, and the checked one is tinted (Radix sets `data-state`).
              <FieldLabel
                key={k}
                htmlFor={`relation-kind-${k}`}
                className="font-normal has-data-[state=checked]:border-primary has-data-[state=checked]:bg-primary/5 dark:has-data-[state=checked]:bg-primary/10"
              >
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>{t(`dialog.${k}`, { ticker: stock.ticker })}</FieldTitle>
                  </FieldContent>
                  <RadioGroupItem value={k} id={`relation-kind-${k}`} autoFocus={i === 0} aria-label={t(`dialog.${k}`, { ticker: stock.ticker })} />
                </Field>
              </FieldLabel>
            ))}
          </RadioGroup>
        </FieldSet>
      ) : null}

      {!edit ? (
        <Field data-invalid={partyError || serverErrors.from || serverErrors.to ? true : undefined}>
          <FieldLabel htmlFor="relation-party">{t('dialog.company')}</FieldLabel>
          <PartyCombobox
            id="relation-party"
            reads={reads}
            value={values.party}
            exclude={exclude}
            invalid={partyError}
            describedBy={partyError ? 'relation-party-error' : undefined}
            disabled={pending}
            autoFocus={fixedSupplier}
            onChange={(choice) => {
              set('party', choice)
              setPartyError(false)
            }}
          />
          {partyError ? <FieldError id="relation-party-error">{t('dialog.companyRequired')}</FieldError> : null}
        </Field>
      ) : null}

      {values.party?.type === 'new' ? (
        <Field>
          <FieldLabel htmlFor="relation-ticker">{t('dialog.ticker')}</FieldLabel>
          <Input id="relation-ticker" autoComplete="off" value={values.tickerText} disabled={pending} onChange={(e) => set('tickerText', cut(e.target.value, TICKER_LIMIT))} />
          <FieldDescription>{t('dialog.newHint')}</FieldDescription>
        </Field>
      ) : null}


      {/* Criticality and segment share one line from `sm`; below it they stack. */}
      {supplies ? (
        <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="relation-criticality">{t('dialog.criticality')}</FieldLabel>
          <Select value={values.criticality || NONE} onValueChange={(v) => set('criticality', v === NONE ? '' : (v as Criticality))} disabled={pending}>
            <SelectTrigger id="relation-criticality" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t('criticality.notSet')}</SelectItem>
              {CRITICALITIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {t(`criticality.${c}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

      {kind === 'customer' ? (
        <Field>
          <FieldLabel htmlFor="relation-segment">{t('dialog.segment')}</FieldLabel>
          <Select value={values.segment || NONE} onValueChange={(v) => set('segment', v === NONE ? '' : (v as Segment))} disabled={pending}>
            <SelectTrigger id="relation-segment" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t('segment.notSet')}</SelectItem>
              {SEGMENTS.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`segment.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}
        </div>
      ) : null}

      {supplies ? (
        <Field data-invalid={serverErrors.role ? true : undefined}>
          <FieldLabel htmlFor="relation-role">{roleLabel}</FieldLabel>
          <Input id="relation-role" autoComplete="off" autoFocus={!!edit} value={values.role} disabled={pending} onChange={(e) => set('role', cut(e.target.value, ROLE_LIMIT))} aria-invalid={serverErrors.role ? true : undefined} />
          {serverErrors.role ? <FieldError>{serverErrors.role}</FieldError> : null}
        </Field>
      ) : null}

      <Field data-invalid={serverErrors.note ? true : undefined}>
        <FieldLabel htmlFor="relation-note">{t('dialog.note')}</FieldLabel>
        <Textarea
          id="relation-note"
          value={values.note}
          disabled={pending}
          onChange={(e) => set('note', cut(e.target.value, NOTE_LIMIT))}
          className="min-h-24 resize-y"
          aria-invalid={serverErrors.note ? true : undefined}
          aria-describedby="relation-note-count"
        />
        <Counter id="relation-note-count" value={values.note} max={NOTE_LIMIT} />
        {serverErrors.note ? <FieldError>{serverErrors.note}</FieldError> : null}
      </Field>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" aria-disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {edit ? t('dialog.save') : t('dialog.add')}
        </Button>
      </DialogFooter>
    </form>
  )
}
