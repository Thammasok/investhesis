import { PlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

type Props = {
  chain: { id: string; name: string }
  /** No stock is saved at all: there is nothing to add. */
  disabled?: boolean
  onClick: (button: HTMLButtonElement) => void
}

/** Add stocks, in the chain header (Lanes and Graph); it comes before Stocks in the tab order. */
export function AddStocksButton({ chain, disabled = false, onClick }: Props) {
  const { t } = useTranslation('chains')
  return (
    <Button type="button" variant="outline" size="sm" disabled={disabled} data-chain-add={chain.id} onClick={(event) => onClick(event.currentTarget)}>
      <PlusIcon aria-hidden="true" />
      {t('add.button')}
    </Button>
  )
}
