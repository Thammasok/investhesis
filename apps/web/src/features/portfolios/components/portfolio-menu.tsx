import { EllipsisIcon, MoveRightIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export type PortfolioMenuActions = {
  onEdit: (id: string, button: HTMLButtonElement) => void
  onMove: (id: string, button: HTMLButtonElement) => void
  onDelete: (id: string, button: HTMLButtonElement) => void
}

type Props = PortfolioMenuActions & {
  portfolio: { id: string; name: string; transactions: number }
  /** How many portfolios the investor has: the last one cannot be deleted, and a move needs another one. */
  count: number
  /** The detail page leaves Edit out of the menu (it has its own button). */
  withEdit?: boolean
}

/** The `⋯` menu of a portfolio. A disabled item stays focusable (`aria-disabled`) and says why. */
export function PortfolioMenu({ portfolio, count, onEdit, onMove, onDelete, withEdit = true }: Props) {
  const { t } = useTranslation('portfolios')
  const button = useRef<HTMLButtonElement>(null)
  const base = useId()
  // A dialog opens after Edit, Move or Delete; Radix would return focus to the trigger after the dialog took it (F-VC-5).
  const chose = useRef(false)
  const choose = (run: (b: HTMLButtonElement) => void) => () => {
    chose.current = true
    if (button.current) run(button.current)
  }
  const moveReason = count < 2 ? t('menu.reasonOnlyOne') : portfolio.transactions === 0 ? t('menu.reasonNoTrades') : null
  const deleteReason = portfolio.transactions > 0 ? t('menu.reasonHasTrades') : count <= 1 ? t('menu.reasonLast') : null
  const blocked = (reason: string | null, run: () => void) => (event: Event) => {
    if (reason) event.preventDefault()
    else run()
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={button} type="button" variant="ghost" size="icon-sm" aria-label={t('menu.actionsFor', { name: portfolio.name })} data-portfolio-menu={portfolio.id}>
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (chose.current) event.preventDefault()
          chose.current = false
        }}
      >
        {withEdit ? (
          <DropdownMenuItem onSelect={choose((b) => onEdit(portfolio.id, b))}>
            <PencilIcon aria-hidden="true" />
            {t('menu.edit')}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          aria-disabled={moveReason ? true : undefined}
          aria-describedby={moveReason ? `${base}-move` : undefined}
          className={moveReason ? 'opacity-60' : undefined}
          onSelect={blocked(moveReason, choose((b) => onMove(portfolio.id, b)))}
        >
          <MoveRightIcon aria-hidden="true" />
          <span className="flex flex-col">
            {t('menu.move')}
            {moveReason ? (
              <span id={`${base}-move`} className="max-w-56 text-xs text-muted-foreground">
                {moveReason}
              </span>
            ) : null}
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          aria-disabled={deleteReason ? true : undefined}
          aria-describedby={deleteReason ? `${base}-delete` : undefined}
          className={deleteReason ? 'opacity-60' : undefined}
          onSelect={blocked(deleteReason, choose((b) => onDelete(portfolio.id, b)))}
        >
          <Trash2Icon aria-hidden="true" />
          <span className="flex flex-col">
            {t('menu.delete')}
            {deleteReason ? (
              <span id={`${base}-delete`} className="max-w-56 text-xs text-muted-foreground">
                {deleteReason}
              </span>
            ) : null}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
