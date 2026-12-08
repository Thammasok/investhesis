import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

type Scope = ReturnType<typeof within>

/** The portfolio dialog's Currency combobox (en or th label). */
export const currencyBox = (scope: Scope = screen) => scope.getByRole('combobox', { name: /^(Currency|สกุลเงิน)$/ })

/** Open the Currency combobox and choose one option (the list is portalled, so it is read from the document). */
export const pickCurrency = async (scope: Scope, currency: 'USD' | 'THB') => {
  await userEvent.click(currencyBox(scope))
  await userEvent.click(await screen.findByRole('option', { name: currency }))
}
