import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export type ChainMenuActions = {
  onEdit: (chainId: string, button: HTMLButtonElement) => void
  onMove: (chainId: string, direction: 'up' | 'down') => void
  onDelete: (chainId: string, button: HTMLButtonElement) => void
}

type Props = ChainMenuActions & {
  chain: { id: string; name: string }
  /** Position among all the investor's chains (not the view), so the ends disable the right item. */
  index: number
  total: number
}

/** The `⋯` menu of a chain: Edit, Move up, Move down (disabled at the ends), Delete. Used by the Lanes card and the Graph header. */
export function ChainMenu({ chain, index, total, onEdit, onMove, onDelete }: Props) {
  const { t } = useTranslation('chains')
  const button = useRef<HTMLButtonElement>(null)
  // After Edit or Delete a dialog opens. Radix would
  // hand focus to the trigger when the close animation ends, after the dialog opened, and the dialog's focus trap would then
  // re-select its first field and replace text typed meanwhile (F-VC-5). Closing with Esc still returns focus to the trigger.
  const chose = useRef(false)
  const choose = (run: () => void) => () => {
    chose.current = true
    run()
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={button} type="button" variant="ghost" size="icon-sm" aria-label={t('menu.actionsFor', { name: chain.name })} data-chain-menu={chain.id}>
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
        <DropdownMenuItem onSelect={choose(() => button.current && onEdit(chain.id, button.current))}>
          <PencilIcon aria-hidden="true" />
          {t('menu.edit')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index <= 0} onSelect={() => onMove(chain.id, 'up')}>
          <ArrowUpIcon aria-hidden="true" />
          {t('menu.moveUp')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index >= total - 1} onSelect={() => onMove(chain.id, 'down')}>
          <ArrowDownIcon aria-hidden="true" />
          {t('menu.moveDown')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={choose(() => button.current && onDelete(chain.id, button.current))}>
          <Trash2Icon className="text-destructive" aria-hidden="true" />
          {t('menu.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
