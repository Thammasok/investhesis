import { CHAIN_AREAS, type ChainArea } from '@investhesis/domain'
import { EllipsisIcon, XIcon } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

type Props = {
  ticker: string
  /** The area the stock sits in; it is not offered as a target. */
  area: ChainArea
  onMove: (to: ChainArea) => void
  onRemove: () => void
}

/** The `⋯` menu beside a lane entry: Move to each other area, and Remove from chain. */
export function StockEntryMenu({ ticker, area, onMove, onRemove }: Props) {
  const { t } = useTranslation('chains')
  // After a choice the entry is redrawn (moved or gone) and the page places focus itself once the re-read is in; Radix would
  // hand focus back to the old trigger after that. Closing with Esc still returns focus to the trigger.
  const chose = useRef(false)
  const choose = (run: () => void) => () => {
    chose.current = true
    run()
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t('stockMenu.actionsFor', { ticker })}>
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
        <DropdownMenuLabel>{t('stockMenu.moveTo')}</DropdownMenuLabel>
        {CHAIN_AREAS.filter((a) => a !== area).map((to) => (
          <DropdownMenuItem key={to} onSelect={choose(() => onMove(to))}>
            {t(`area.${to}`)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={choose(onRemove)}>
          <XIcon aria-hidden="true" />
          {t('stockMenu.remove')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
