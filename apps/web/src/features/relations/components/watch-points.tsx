import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon, Loader2Icon, PencilIcon, PlusIcon, TriangleAlertIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { RelationActionResult } from '../relations-actions'
import { cut } from '../relations-model'
import type { WatchPoint } from '../types'

export const WATCH_LIMIT = 20
const TEXT_LIMIT = 300

/** Where focus goes after the re-read, and the condition that says the re-read is in (else the old list would take it). */
export type WatchFocus =
  | { id: string; until: (points: readonly WatchPoint[]) => boolean }
  | { after: { next?: string; prev?: string }; until: (points: readonly WatchPoint[]) => boolean }
  | null

export type WatchPointsListProps = {
  points: readonly WatchPoint[]
  /** Held by the panel, which outlives the section's remount after each re-read, so the focus request survives it. */
  focusRef: React.RefObject<WatchFocus>
  addRef: React.RefObject<HTMLButtonElement | null>
  headingRef?: React.RefObject<HTMLHeadingElement | null> | undefined
  onAdd: () => void
  onEdit: (point: WatchPoint) => void
  onMove: (point: WatchPoint, direction: 'up' | 'down') => void
  onDelete: (point: WatchPoint, index: number) => void
}

export type WatchTarget = { mode: 'add' } | { mode: 'edit'; point: WatchPoint }

export const watchMenuOf = (id: string) => document.querySelector<HTMLElement>(`[data-watch-menu="${CSS.escape(id)}"]`)

/** The stock's watch points: an ordered list. Everything that changes data lives in the panel. */
export function WatchPointsList({ points, focusRef, addRef, headingRef, onAdd, onEdit, onMove, onDelete }: WatchPointsListProps) {
  const { t } = useTranslation('relations')
  // Set by a menu item that opens a dialog or acts at once, read when the menu closes.
  const skipFocusReturn = useRef(false)
  const atLimit = points.length >= WATCH_LIMIT

  // After a re-read the list remounts: place focus where the last action asked.
  useEffect(() => {
    const request = focusRef.current
    if (!request || !request.until(points)) return
    if ('id' in request) {
      const target = watchMenuOf(request.id)
      if (!target) return
      target.focus()
    } else {
      const target = (request.after.next && watchMenuOf(request.after.next)) || (request.after.prev && watchMenuOf(request.after.prev)) || addRef.current || headingRef?.current
      target?.focus()
    }
    focusRef.current = null
  })

  const addButton = (
    <Button ref={addRef} type="button" variant="outline" size="sm" aria-disabled={atLimit} onClick={() => !atLimit && onAdd()}>
      <PlusIcon aria-hidden="true" />
      {t('watch.add')}
    </Button>
  )
  const choose = (run: () => void) => () => {
    skipFocusReturn.current = true
    run()
  }

  return (
    <section aria-labelledby="relations-watch-title" className="space-y-2" data-watch-points>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="relations-watch-title" tabIndex={-1} data-relation-group="watch" className="text-sm font-medium">
          {t('watch.title')} <span className="font-normal text-muted-foreground tabular-nums">· {points.length}</span>
        </h3>
        {atLimit ? (
          <Tooltip>
            <TooltipTrigger asChild>{addButton}</TooltipTrigger>
            <TooltipContent>{t('watch.limit')}</TooltipContent>
          </Tooltip>
        ) : (
          addButton
        )}
      </div>
      {points.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('watch.empty')}</p>
      ) : (
        <ol className="list-decimal space-y-1 pl-6 marker:text-muted-foreground">
          {points.map((point, index) => (
            <li key={point.id} data-watch-point={point.id}>
              <div className="flex items-start gap-2">
                <p className="flex-1 break-words whitespace-pre-line">{point.text}</p>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t('watch.menu', { n: index + 1 })} data-watch-menu={point.id}>
                      <EllipsisIcon aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    onCloseAutoFocus={(event) => {
                      if (skipFocusReturn.current) event.preventDefault()
                      skipFocusReturn.current = false
                    }}
                  >
                    <DropdownMenuItem onSelect={choose(() => onEdit(point))}>
                      <PencilIcon aria-hidden="true" />
                      {t('watch.edit')}
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={index === 0} onSelect={choose(() => onMove(point, 'up'))}>
                      <ArrowUpIcon aria-hidden="true" />
                      {t('watch.moveUp')}
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={index === points.length - 1} onSelect={choose(() => onMove(point, 'down'))}>
                      <ArrowDownIcon aria-hidden="true" />
                      {t('watch.moveDown')}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={choose(() => onDelete(point, index))}>
                      <Trash2Icon className="text-destructive" aria-hidden="true" />
                      {t('watch.delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export function WatchDialog({
  target,
  open,
  onOpenChange,
  onSaved,
  onCloseAutoFocus,
}: {
  target: WatchTarget
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: (point: WatchPoint, kind: 'added' | 'updated') => void
  onCloseAutoFocus: (event: Event) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        <WatchForm key={target.mode === 'edit' ? target.point.id : 'add'} target={target} onSaved={onSaved} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function WatchForm({ target, onSaved, onCancel }: { target: WatchTarget; onSaved: (point: WatchPoint, kind: 'added' | 'updated') => void; onCancel: () => void }) {
  const { t } = useTranslation('relations')
  const fetcher = useFetcher<RelationActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const original = target.mode === 'edit' ? target.point : null
  const [text, setText] = useState(original?.text ?? '')
  const [empty, setEmpty] = useState(false)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data
  const failure = result && !result.ok ? result.message : null

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok && 'watchPoint' in result && (result.intent === 'add-watch-point' || result.intent === 'edit-watch-point')) {
      onSaved(result.watchPoint, result.intent === 'add-watch-point' ? 'added' : 'updated')
    }
  })

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending || sending.current) return
    const clean = text.replaceAll('\r\n', '\n').trim()
    if (clean === '') {
      setEmpty(true)
      return
    }
    if (original && clean === original.text) {
      onCancel()
      return
    }
    sending.current = true
    const intent = original ? 'edit-watch-point' : 'add-watch-point'
    void Promise.resolve(fetcher.submit({ intent, pointId: original?.id ?? '', payload: JSON.stringify({ text: clean }) }, { method: 'post' })).catch(() => {
      sending.current = false
    })
  }

  const count = [...text].length
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{original ? t('watch.editTitle') : t('watch.addTitle')}</DialogTitle>
        <DialogDescription className="sr-only">{t('dialog.description')}</DialogDescription>
      </DialogHeader>
      {failure ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription className="text-foreground">{failure}</AlertDescription>
        </Alert>
      ) : null}
      <Field data-invalid={empty ? true : undefined}>
        <FieldLabel htmlFor="watch-text">{t('watch.label')}</FieldLabel>
        <Textarea
          id="watch-text"
          autoFocus
          value={text}
          disabled={pending}
          onChange={(e) => {
            setText(cut(e.target.value, TEXT_LIMIT))
            setEmpty(false)
          }}
          className="min-h-24 resize-y"
          aria-invalid={empty ? true : undefined}
          aria-describedby="watch-count"
        />
        <p id="watch-count" className={cn('text-right text-xs tabular-nums text-muted-foreground', count > TEXT_LIMIT && 'font-medium text-foreground')}>
          {count} / {TEXT_LIMIT}
        </p>
        {empty ? <FieldError>{t('watch.required')}</FieldError> : null}
      </Field>
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('watch.cancel')}
        </Button>
        <Button type="submit" aria-disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {original ? t('watch.save') : t('watch.addAction')}
        </Button>
      </DialogFooter>
    </form>
  )
}
