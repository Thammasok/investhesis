import { emptyNoteDoc, NOTE_LIMITS, type Note, type NoteDocType } from '@investhesis/domain'
import { Loader2Icon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NoteEditorField } from '../editor/note-editor-field'
import type { NoteActionResult, NoteField, NoteProblem } from '../note-actions'
import { checkValues, createBody, cutTitle, isDirty, patchBody } from '../note-form-model'

export type NoteFormProps = {
  /** `new` posts to the stock; `edit` patches `note`. */
  mode: 'new' | 'edit'
  note?: Note | undefined
  /** The saved note, or `null` when nothing changed (nothing was sent). */
  onSaved: (note: Note | null) => void
  onCancel: () => void
  /** Whether the form holds unsaved changes (reported on every change, and `false` when it goes away). */
  onDirtyChange: (dirty: boolean) => void
  /** The stock or note is gone: the parent re-reads. */
  onGone?: () => void
}

/** Title and body of a note, in the sheet or the Notes page. The editor is a lazy chunk; what was typed survives any failure. */
export function NoteForm({ mode, note, onSaved, onCancel, onDirtyChange, onGone }: NoteFormProps) {
  const { t } = useTranslation(['notes', 'common'])
  const fetcher = useFetcher<NoteActionResult>()
  const ids = { title: useId(), label: useId(), count: useId(), titleProblem: useId(), bodyProblem: useId() }
  const root = useRef<HTMLFormElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const [title, setTitle] = useState(note?.title ?? '')
  const [body, setBody] = useState<NoteDocType>(note?.body ?? emptyNoteDoc)
  const [problems, setProblems] = useState<Partial<Record<NoteField, NoteProblem>>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const pending = fetcher.state !== 'idle'

  const dirty = isDirty(note ?? null, { title, body })
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])
  useEffect(() => titleRef.current?.focus(), [])

  const focusProblem = (found: Partial<Record<NoteField, NoteProblem>>) => {
    if (found.title) titleRef.current?.focus()
    else if (found.body) root.current?.querySelector<HTMLElement>('[role="textbox"]')?.focus()
  }

  useEffect(() => {
    const result = fetcher.data
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) {
      if ('note' in result) onSaved(result.note)
      return
    }
    if (result.errors) {
      const found = Object.fromEntries(result.errors.map((e) => [e.field, e.problem]))
      setProblems(found)
      focusProblem(found)
    } else setFailure(result.message)
    if (result.gone) onGone?.()
  })

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (sending.current) return
    const checked = checkValues({ title, body })
    if (!checked.ok) {
      setProblems(checked.problems)
      setFailure(null)
      focusProblem(checked.problems)
      return
    }
    setProblems({})
    setFailure(null)
    let payload: object
    if (mode === 'edit' && note) {
      payload = patchBody(note, { title, body })
      if (Object.keys(payload).length === 0) return onSaved(null)
    } else payload = createBody(checked.value)
    sending.current = true
    void Promise.resolve(
      fetcher.submit({ intent: mode === 'edit' ? 'edit-note' : 'add-note', noteId: note?.id ?? '', payload: JSON.stringify(payload) }, { method: 'post' }),
    ).catch(() => {
      sending.current = false
    })
  }

  const length = [...title].length
  return (
    <form ref={root} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field data-invalid={problems.title ? true : undefined}>
        <FieldLabel htmlFor={ids.title}>{t('notes:form.title')}</FieldLabel>
        <Input
          ref={titleRef}
          id={ids.title}
          value={title}
          autoComplete="off"
          aria-invalid={problems.title ? true : undefined}
          aria-describedby={[length >= 100 ? ids.count : '', problems.title ? ids.titleProblem : ''].filter(Boolean).join(' ') || undefined}
          onChange={(event) => {
            setTitle(cutTitle(event.target.value))
            setProblems((p) => ({ ...p, title: undefined }))
          }}
        />
        {length >= 100 ? (
          <p id={ids.count} className="text-end text-xs tabular-nums text-muted-foreground">
            {t('notes:form.counter', { count: length, max: NOTE_LIMITS.title })}
          </p>
        ) : null}
        {problems.title ? <FieldError id={ids.titleProblem}>{t(`notes:form.problems.${problems.title}`)}</FieldError> : null}
      </Field>
      <div className="flex flex-col gap-2">
        <Label id={ids.label}>{t('notes:form.body')}</Label>
        <NoteEditorField
          value={body}
          labelledBy={ids.label}
          describedBy={problems.body ? ids.bodyProblem : undefined}
          invalid={problems.body !== undefined}
          onChange={(doc) => {
            setBody(doc)
            setProblems((p) => ({ ...p, body: undefined }))
          }}
        />
        {problems.body ? (
          <p id={ids.bodyProblem} role="alert" className="text-sm text-destructive">
            {t(`notes:form.problems.${problems.body}`)}
          </p>
        ) : null}
      </div>
      {failure ? (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          {t('notes:form.cancel')}
        </Button>
        <Button type="submit" size="sm" aria-disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {pending ? t('notes:form.saving') : t('notes:form.save')}
        </Button>
      </div>
    </form>
  )
}
