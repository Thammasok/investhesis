import { UploadIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRevalidator, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { loose } from '@/i18n/loose-t'
import type { ApiClient } from '@/lib/api-client'
import { financialsSearch } from '../financials-model'
import type { FinancialCurrency } from '../types'
import { FinancialsImportDialog, type ImportedResult } from './financials-import-dialog'

type Props = {
  api: ApiClient
  stock: { id: string; ticker: string; currency: FinancialCurrency }
  /** The card heading, which takes focus once the re-read is in. */
  headingRef: React.RefObject<HTMLElement | null>
}

/**
 * The Import button and its dialog. After a success: a toast, a re-read, the view moves to the first imported
 * statement (written with `replace`), and focus lands on the card heading once the new figures are on screen.
 */
export function FinancialsImportButton({ api, stock, headingRef }: Props) {
  const { t } = useTranslation('financials')
  const lt = loose(t)
  const [open, setOpen] = useState(false)
  const [params, setParams] = useSearchParams()
  const revalidator = useRevalidator()
  const opener = useRef<HTMLButtonElement>(null)
  const [focusPending, setFocusPending] = useState(false)
  const sawBusy = useRef(false)

  // The heading remounts with the re-read: wait for it to start and finish, with a timer as the fallback.
  useEffect(() => {
    if (!focusPending) return
    if (revalidator.state !== 'idle') sawBusy.current = true
    if (revalidator.state === 'idle' && sawBusy.current) {
      headingRef.current?.focus()
      setFocusPending(false)
      return
    }
    const timer = setTimeout(() => {
      headingRef.current?.focus()
      setFocusPending(false)
    }, 1500)
    return () => clearTimeout(timer)
  }, [focusPending, revalidator.state, headingRef])

  function imported({ totals, statement }: ImportedResult) {
    const n = (v: number) => v.toLocaleString('en-US')
    toast.success(
      lt('import.toast.done', {
        periods: lt('import.toast.periods', { count: totals.periodsAdded, n: n(totals.periodsAdded) }),
        values: lt('import.toast.values', { count: totals.valuesAdded, n: n(totals.valuesAdded) }),
      }),
    )
    sawBusy.current = false
    void revalidator.revalidate()
    if (statement) setParams(new URLSearchParams(financialsSearch(params, { statement })), { replace: true })
    setFocusPending(true)
  }

  return (
    <>
      <Button ref={opener} type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <UploadIcon aria-hidden="true" />
        {t('import.button')}
      </Button>
      <FinancialsImportDialog api={api} stock={stock} open={open} onOpenChange={setOpen} onImported={imported} returnFocusTo={opener} />
    </>
  )
}
