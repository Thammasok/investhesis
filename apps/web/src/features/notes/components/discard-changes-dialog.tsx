import { useTranslation } from 'react-i18next'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

type Props = { open: boolean; onKeep: () => void; onDiscard: () => void }

/** FR-013: Keep editing (the default focus) or Discard. */
export function DiscardChangesDialog({ open, onKeep, onDiscard }: Props) {
  const { t } = useTranslation('notes')
  return (
    <AlertDialog open={open}>
      <AlertDialogContent onEscapeKeyDown={onKeep}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('discard.title')}</AlertDialogTitle>
          <AlertDialogDescription>{t('discard.body')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onKeep}>{t('discard.keep')}</AlertDialogCancel>
          <AlertDialogAction onClick={onDiscard}>{t('discard.discard')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
