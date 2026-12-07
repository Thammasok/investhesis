import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { asJson, type PortfolioActionResult } from '../portfolios-data'

type Source = { id: string; name: string; transactions: number; heldStocks: number }

type Props = {
  source: Source | null
  /** Every portfolio, in name order; the source is left out of the choices. */
  portfolios: readonly { id: string; name: string }[]
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo: React.RefObject<HTMLElement | null>
  onMoved: (result: Extract<PortfolioActionResult, { intent: 'move'; ok: true }>) => void
}

/** Move all transactions of one portfolio into another. */
export function MovePortfolioDialog({ source, portfolios, open, onOpenChange, returnFocusTo, onMoved }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          returnFocusTo.current?.focus()
        }}
      >
        {source ? <Body source={source} portfolios={portfolios} onDone={() => onOpenChange(false)} onMoved={onMoved} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function Body({ source, portfolios, onDone, onMoved }: { source: Source; portfolios: Props['portfolios']; onDone: () => void; onMoved: Props['onMoved'] }) {
  const { t } = useTranslation(['portfolios', 'common'])
  const fetcher = useFetcher<PortfolioActionResult>()
  const sending = useRef(false)
  const handled = useRef<unknown>(null)
  const [target, setTarget] = useState('')
  const [missing, setMissing] = useState(false)
  const choices = portfolios.filter((p) => p.id !== source.id)
  const pending = fetcher.state !== 'idle'
  const result = fetcher.data?.intent === 'move' ? fetcher.data : undefined

  useEffect(() => {
    if (!result || handled.current === result) return
    handled.current = result
    sending.current = false
    if (result.ok) {
      onDone()
      onMoved(result)
    }
  })

  const submit = () => {
    if (sending.current) return
    if (!target) return setMissing(true)
    sending.current = true
    const toName = choices.find((p) => p.id === target)?.name ?? ''
    void fetcher.submit(asJson({ intent: 'move', portfolioId: source.id, to: target, toName }), { method: 'post', encType: 'application/json' })
  }

  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t('portfolios:move.title', { name: source.name })}</DialogTitle>
        <DialogDescription>
          {source.heldStocks > 0
            ? t('portfolios:move.summaryHeld', {
                trades: t('portfolios:card.trades', { count: source.transactions }),
                stocks: t('portfolios:card.held', { count: source.heldStocks }),
              })
            : t('portfolios:move.summary', { trades: t('portfolios:card.trades', { count: source.transactions }) })}
        </DialogDescription>
      </DialogHeader>
      {result && !result.ok ? (
        <Alert variant="destructive">
          <AlertDescription className="text-foreground">{result.message}</AlertDescription>
        </Alert>
      ) : null}
      <Field data-invalid={missing ? true : undefined}>
        <FieldLabel htmlFor="move-target">{t('portfolios:move.target')}</FieldLabel>
        <Select
          value={target}
          onValueChange={(value) => {
            setTarget(value)
            setMissing(false)
          }}
        >
          <SelectTrigger id="move-target" className="w-full" aria-invalid={missing ? true : undefined}>
            <SelectValue placeholder={t('portfolios:move.choose')} />
          </SelectTrigger>
          <SelectContent>
            {choices.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <p className="text-sm text-muted-foreground">{t('portfolios:move.note', { name: source.name })}</p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {t('common:cancel')}
        </Button>
        <Button type="button" aria-disabled={pending ? true : undefined} onClick={submit}>
          {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {pending ? t('portfolios:move.moving') : t('portfolios:move.move')}
        </Button>
      </DialogFooter>
    </div>
  )
}
