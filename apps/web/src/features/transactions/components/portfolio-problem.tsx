import { useTranslation } from 'react-i18next'
import { i18n } from '@/i18n/i18n'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import type { PortfolioIssue } from '../transaction-form-model'

type Props = {
  id: string
  /** The text of the problem: the unset or mismatch wording, or a server answer on the Portfolio field. */
  message: string
  /** Given for the unset problem: the button that opens Set currency. */
  onSetCurrency?: (() => void) | undefined
}

/** The Portfolio field's problem text with an optional Set currency link button after it. */
export function PortfolioProblem({ id, message, onSetCurrency }: Props) {
  const { t } = useTranslation('portfolios')
  return (
    <FieldError id={id} role={undefined}>
      {message}
      {onSetCurrency ? (
        <Button type="button" variant="link" size="sm" className="ml-2 h-auto p-0" onClick={onSetCurrency}>
          {t('currency.set')}
        </Button>
      ) : null}
    </FieldError>
  )
}

/** The wording of a portfolio issue, in the current language (call it while rendering, so a language switch re-words it). */
export function issueText(issue: PortfolioIssue): string {
  return issue.kind === 'unset'
    ? i18n.t('shares:dialog.portfolioUnset', { name: issue.name })
    : i18n.t('shares:dialog.portfolioMismatch', {
        name: issue.name,
        log: issue.log,
        currency: issue.currency,
      })
}
