import type { ActionFunctionArgs, ShouldRevalidateFunction } from 'react-router'
import { createCashAction, createCashLoader, isCashIntent } from '@/features/cash/cash-data'
import type { ApiClient } from '@/lib/api-client'
import { isCashWrite, revalidateUnlessQueryOnly } from '@/routers/should-revalidate'
import { createPortfolioLoader, createPortfoliosAction } from './portfolios-data'

// Everything here loads with the page (`lazy` of the routes), so the entry chunk holds none of it.

const intentOf = (json: unknown): string | undefined => (typeof json === 'object' && json !== null ? String((json as { intent?: unknown }).intent) : undefined)

/** A cash save changes nothing the page's own four reads hold (the portfolio, its stocks, lists and settings), so only the cash route re-reads. */
const revalidatePortfolio: ShouldRevalidateFunction = (args) => (isCashWrite(args) ? false : revalidateUnlessQueryOnly(args))

/** The cash read follows the cash saves, a move and a delete or restore; a rename or a currency change leaves it as it is. */
const revalidateCash: ShouldRevalidateFunction = (args) => (args.formMethod && ['create', 'edit'].includes(intentOf(args.json) ?? '') ? false : revalidateUnlessQueryOnly(args))

/** The `/portfolios/:id` route: the page, its four reads, the portfolio actions plus the cash ones. */
export async function portfolioDetailRoute(api: ApiClient) {
  const view = await import('@/views/portfolio-detail')
  const portfolios = createPortfoliosAction(api)
  const cash = createCashAction(api)
  // The body can be read once: look at the intent on a copy, then hand the request to the action that owns it.
  const action = async (args: ActionFunctionArgs) => {
    const body: unknown = await args.request.clone().json().catch(() => null)
    return isCashIntent(intentOf(body)) ? cash(args) : portfolios(args)
  }
  return { Component: view.Component, loader: createPortfolioLoader(api), action, shouldRevalidate: revalidatePortfolio }
}

/** The index child of the detail route: no page of its own, it only holds the cash read so a cash save can re-read it alone. */
export function portfolioCashRoute(api: ApiClient) {
  return { Component: () => null, loader: createCashLoader(api), shouldRevalidate: revalidateCash }
}
