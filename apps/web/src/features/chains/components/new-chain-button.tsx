import { CHAIN_LIMITS } from '@investhesis/domain'
import { PlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** New chain in the page header; at 200 chains it is `aria-disabled` (still focusable) with the reason in a tooltip. */
export function NewChainButton({ count, onClick }: { count: number; onClick: (button: HTMLButtonElement) => void }) {
  const { t } = useTranslation('chains')
  const full = count >= CHAIN_LIMITS.chainsPerUser
  const button = (
    <Button
      type="button"
      className="w-full sm:w-auto"
      data-new-chain
      aria-disabled={full ? true : undefined}
      aria-describedby={full ? 'new-chain-limit' : undefined}
      onClick={(e) => {
        if (!full) onClick(e.currentTarget)
      }}
    >
      <PlusIcon aria-hidden="true" />
      {t('newChain')}
    </Button>
  )
  if (!full) return button
  return (
    <>
      <span id="new-chain-limit" className="sr-only">
        {t('limit')}
      </span>
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent>{t('limit')}</TooltipContent>
      </Tooltip>
    </>
  )
}
