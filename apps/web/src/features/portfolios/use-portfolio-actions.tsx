import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useFetcher, useFetchers, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { DeletePortfolioDialog } from './components/delete-portfolio-dialog'
import { MovePortfolioDialog } from './components/move-portfolio-dialog'
import { PortfolioDialog } from './components/portfolio-dialog'
import { asJson, type PortfolioActionResult, type PortfolioSnapshot } from './portfolios-data'

type P = { id: string; name: string; description: string | null; currency: 'USD' | 'THB' | null; transactions: number; heldStocks: number }

export type EditOptions = { focus?: 'currency' }

type FocusRequest = { menu: string } | { heading: true }

/** Sonner hands focus back to what had it before a toast when the toast loses focus; blurring first lets it do that before the page places focus. */
const afterToastFocus = (run: () => void) => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  queueMicrotask(run)
}

/**
 * What both Portfolios pages share: the three dialogs, the Undo toast of a delete and the focus rules. A request for
 * focus is placed once no fetcher is busy, because every action re-reads the page and remounts the buttons.
 * `stay` is the detail page: a delete there goes back to the list, which raises the toast.
 */
export function usePortfolioActions({ portfolios, stay = false }: { portfolios: readonly P[]; stay?: boolean }) {
  const { t } = useTranslation('portfolios')
  const navigate = useNavigate()
  const location = useLocation()
  const returnFocusTo = useRef<HTMLElement | null>(null)
  const [dialog, setDialog] = useState<{ mode: 'create' | 'edit'; id: string | null; focus?: 'currency' } | null>(null)
  // The dialogs keep their own copy of the portfolio: a re-read can remove it from the list while the dialog is still answering.
  const [moving, setMoving] = useState<P | null>(null)
  const [deleting, setDeleting] = useState<P | null>(null)
  const [request, setRequest] = useState<FocusRequest | null>(null)
  const neighbour = useRef<string | null>(null)
  const restorer = useFetcher<PortfolioActionResult>()
  const busy = useFetchers().some((f) => f.state !== 'idle')
  const handledState = useRef<unknown>(null)
  const handledRestore = useRef<unknown>(null)

  const open = (button: HTMLElement | null) => {
    returnFocusTo.current = button
    setRequest(null)
  }
  const openCreate = (button: HTMLElement | null) => {
    open(button)
    setDialog({ mode: 'create', id: null })
  }
  const openEdit = (id: string, button: HTMLElement | null, options?: EditOptions) => {
    open(button)
    setDialog({ mode: 'edit', id, ...(options?.focus ? { focus: options.focus } : {}) })
  }
  const openMove = (id: string, button: HTMLElement | null) => {
    open(button)
    setMoving(portfolios.find((p) => p.id === id) ?? null)
  }
  const openDelete = (id: string, button: HTMLElement | null) => {
    const at = portfolios.findIndex((p) => p.id === id)
    neighbour.current = portfolios[at + 1]?.id ?? portfolios[at - 1]?.id ?? null
    open(button)
    setDeleting(portfolios.find((p) => p.id === id) ?? null)
  }

  const raiseUndo = (snapshot: PortfolioSnapshot) => {
    toast(t('results.deleted', { name: snapshot.name }), {
      duration: 5000,
      action: {
        label: t('results.undo'),
        onClick: () => afterToastFocus(() => void restorer.submit(asJson({ intent: 'restore', snapshot }), { method: 'post', encType: 'application/json' })),
      },
    })
  }
  const deleted = (result: Extract<PortfolioActionResult, { intent: 'delete'; ok: true }>) => {
    if (stay) {
      void navigate('/portfolios', { state: { deleted: result.snapshot } })
      return
    }
    returnFocusTo.current = null
    setRequest(neighbour.current ? { menu: neighbour.current } : { heading: true })
    raiseUndo(result.snapshot)
  }
  // The list page raises the Undo toast of a delete made on a detail page, once.
  useEffect(() => {
    const snapshot = (location.state as { deleted?: PortfolioSnapshot } | null)?.deleted
    if (!snapshot || handledState.current === snapshot) return
    handledState.current = snapshot
    raiseUndo(snapshot)
    setRequest({ heading: true })
    void navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])
  useEffect(() => {
    const data = restorer.data
    if (data?.intent === 'restore' && data.ok && handledRestore.current !== data) {
      handledRestore.current = data
      setRequest({ menu: data.portfolioId })
    }
  })

  useEffect(() => {
    if (!request || busy) return
    const target =
      'menu' in request
        ? document.querySelector<HTMLElement>(`[data-portfolio-menu="${request.menu}"]`)
        : document.querySelector<HTMLElement>('h1')
    if (!target) return
    target.focus()
    setRequest(null)
  })

  const saved = (result: Extract<PortfolioActionResult, { ok: true }>) => {
    returnFocusTo.current = null
    setRequest({ menu: result.portfolioId })
  }
  const moved = (result: Extract<PortfolioActionResult, { intent: 'move'; ok: true }>) => {
    returnFocusTo.current = null
    setRequest({ menu: result.portfolioId })
  }

  const edited = portfolios.find((p) => p.id === dialog?.id) ?? null
  const dialogs: ReactNode = (
    <>
      <PortfolioDialog
        key={dialog ? `${dialog.mode}:${dialog.id ?? ''}` : 'closed'}
        mode={dialog?.mode ?? 'create'}
        portfolio={edited ?? undefined}
        focus={dialog?.focus}
        open={dialog !== null}
        onOpenChange={(next) => !next && setDialog(null)}
        returnFocusTo={returnFocusTo}
        onSaved={saved}
      />
      <MovePortfolioDialog
        source={moving}
        portfolios={portfolios}
        open={moving !== null}
        onOpenChange={(next) => !next && setMoving(null)}
        returnFocusTo={returnFocusTo}
        onMoved={moved}
      />
      <DeletePortfolioDialog
        portfolio={deleting}
        open={deleting !== null}
        onOpenChange={(next) => !next && setDeleting(null)}
        returnFocusTo={returnFocusTo}
        onDeleted={deleted}
      />
    </>
  )
  return { openCreate, openEdit, openMove, openDelete, dialogs }
}
