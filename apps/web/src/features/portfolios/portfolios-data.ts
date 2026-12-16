import { MAX_PORTFOLIOS, PortfolioInput, type PortfolioSummary } from '@investhesis/domain'
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { toast } from 'sonner'
import { i18n, isLanguage } from '@/i18n/i18n'
import { serverMessageText } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'
import type { Settings } from '@/features/stock-filters/page-data'
import type { ListSummary, Stock } from '@/features/stocks/types'

export type PortfoliosPageData = { portfolios: PortfolioSummary[]; settings: Settings; stocks: Stock[] }
/** One trade of the portfolio's list, with the stock it belongs to (`GET /portfolios/{id}/transactions`). */
export type PortfolioPageData = Omit<PortfoliosPageData, 'stocks'> & {
  portfolio: PortfolioSummary
  stocks: Stock[]
  lists: ListSummary[]
}

/** What a delete answers and a restore takes back. */
export type PortfolioSnapshot = { id: string; name: string; description: string | null; createdAt: string; updatedAt: string }

/** Loader of `/portfolios`: the portfolios, the stocks (held rows) and the settings (the USD/THB rate), read together (overview ADR-002). */
export const createPortfoliosLoader =
  (api: ApiClient) =>
  async (): Promise<PortfoliosPageData> => {
    const [portfolios, stocks, settings] = await Promise.all([
      api.get<{ items: PortfolioSummary[] }>('/portfolios'),
      api.get<{ items: Stock[] }>('/stocks'),
      api.get<Settings>('/settings'),
    ])
    return { portfolios: portfolios.items, stocks: stocks.items, settings }
  }

/** Loader of `/portfolios/:id`; an unknown id is the not-found page. */
export const createPortfolioLoader =
  (api: ApiClient) =>
  async ({ params }: LoaderFunctionArgs): Promise<PortfolioPageData> => {
    const [portfolios, stocks, lists, settings] = await Promise.all([
      api.get<{ items: PortfolioSummary[] }>('/portfolios'),
      api.get<{ items: Stock[] }>('/stocks'),
      api.get<{ items: ListSummary[] }>('/lists'),
      api.get<Settings>('/settings'),
    ])
    const portfolio = portfolios.items.find((p) => p.id === params.id)
    if (!portfolio) throw new Response('Not found', { status: 404 })
    return { portfolio, portfolios: portfolios.items, stocks: stocks.items, lists: lists.items, settings }
  }

type Failure = {
  ok: false
  message: string
  /** The field the message belongs to. */
  field?: 'name' | 'description' | 'currency'
  /** `409 portfolio_exists`: the portfolio that already has the name. */
  exists?: { id: string; name: string }
  gone?: true
  /** `409 portfolio_currency_locked`: the portfolio got trades while the dialog was open. */
  locked?: true
}

/** What the dialogs and pages get back, by intent. Problems the user can act on are data; anything else reaches the error page. */
export type PortfolioActionResult =
  | { intent: 'create'; ok: true; portfolioId: string; name: string }
  | ({ intent: 'create' } & Failure)
  | { intent: 'edit'; ok: true; portfolioId: string; name: string }
  | ({ intent: 'edit' } & Failure)
  | { intent: 'delete'; ok: true; portfolioId: string; name: string; snapshot: PortfolioSnapshot }
  | ({ intent: 'delete' } & Failure)
  | { intent: 'restore'; ok: true; portfolioId: string; name: string }
  | ({ intent: 'restore' } & Failure)
  | { intent: 'move'; ok: true; portfolioId: string; toName: string; moved: number; stocks: number }
  | ({ intent: 'move' } & Failure)

/** A JSON body for `fetcher.submit`. */
export const asJson = (body: unknown): never => body as never

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

const bodyOf = (error: ApiError): Record<string, unknown> => (isRecord(error.body) ? error.body : {})

/** Checks a name and description as the API will, so the dialog can show the problem without a request. */
export function checkPortfolio(input: { name: string; description: string }):
  | { ok: true; name: string; description: string | null }
  | { ok: false; field: 'name' | 'description'; message: string } {
  // The currency is checked by the dialog (it needs its own message and focus), so a placeholder keeps it out of this check.
  const parsed = PortfolioInput.safeParse({ name: input.name, currency: 'USD', description: input.description })
  if (parsed.success) return { ok: true, name: parsed.data.name, description: parsed.data.description ?? null }
  const issue = parsed.error.issues[0]
  const field = issue?.path[0] === 'description' ? 'description' : 'name'
  return { ok: false, field, message: serverMessageText(issue?.message ?? '', i18n.t) }
}

/** What a delete refused for a portfolio that still holds something says: its trades and cash entries counted, or the plain text when the answer carries no counts. */
function notEmptyText(b: Record<string, unknown>): string {
  const [trades, cashEntries] = [Number(b.transactions), Number(b.cashEntries)]
  if (!Number.isInteger(trades) || !Number.isInteger(cashEntries)) return i18n.t('portfolios:results.hasTrades')
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const parts = [
    ...(trades > 0 ? [i18n.t('portfolios:card.trades', { count: trades })] : []),
    ...(cashEntries > 0 ? [i18n.t('portfolios:results.cashEntries', { count: cashEntries })] : []),
  ]
  return parts.length === 0 ? i18n.t('portfolios:results.hasTrades') : i18n.t('portfolios:results.notEmpty', { what: new Intl.ListFormat(lng, { style: 'long', type: 'conjunction' }).format(parts) })
}

/** Failure of a write: the field problem, the existing name, a vanished portfolio, or a plain message. */
function failure(intent: 'create' | 'edit' | 'delete' | 'restore' | 'move', error: ApiError, fallback: string): PortfolioActionResult {
  const b = bodyOf(error)
  if (error.status === 404) return { intent, ok: false, message: i18n.t('portfolios:results.gone'), gone: true }
  if (error.status === 409 && error.code === 'portfolio_exists' && typeof b.existingId === 'string')
    return { intent, ok: false, message: i18n.t('portfolios:dialog.exists', { name: str(b.existingName) }), field: 'name', exists: { id: b.existingId, name: str(b.existingName) } }
  if (error.status === 409 && error.code === 'portfolio_limit') return { intent, ok: false, message: i18n.t('portfolios:results.limit', { max: MAX_PORTFOLIOS }) }
  if (error.status === 409 && error.code === 'portfolio_not_empty') return { intent, ok: false, message: notEmptyText(b) }
  if (error.status === 409 && error.code === 'last_portfolio') return { intent, ok: false, message: i18n.t('portfolios:results.last') }
  if (error.status === 409 && error.code === 'portfolio_restore_exists') return { intent, ok: false, message: i18n.t('portfolios:results.nameTaken') }
  if (error.status === 409 && error.code === 'portfolio_currency_locked')
    return { intent, ok: false, message: i18n.t('portfolios:currency.lockedRace'), field: 'currency', locked: true }
  const named = error.errors.find((e) => e.path === 'name' || e.path === 'description' || e.path === 'entry.name')
  if (error.status === 400 && named)
    return { intent, ok: false, message: serverMessageText(named.message, i18n.t), field: named.path.endsWith('description') ? 'description' : 'name' }
  return { intent, ok: false, message: fallback }
}

/**
 * Action of `/portfolios` and `/portfolios/:id`. The intent comes in the JSON body (`create`, `edit`, `delete`, `restore`,
 * `move`). Success toasts are raised here except the delete one, which carries Undo and is raised by the page.
 */
export const createPortfoliosAction =
  (api: ApiClient) =>
  async ({ request }: ActionFunctionArgs): Promise<PortfolioActionResult> => {
    const body: unknown = await request.json().catch(() => null)
    if (!isRecord(body)) return { intent: 'move', ok: false, message: i18n.t('portfolios:results.unknownAction') }
    const id = encodeURIComponent(str(body.portfolioId))
    try {
      switch (body.intent) {
        case 'create': {
          const send: Record<string, unknown> = { name: body.name, currency: body.currency }
          if (typeof body.description === 'string') send.description = body.description
          const p = await api.post<{ id: string; name: string }>('/portfolios', { body: send })
          toast.success(i18n.t('portfolios:results.created', { name: p.name }))
          return { intent: 'create', ok: true, portfolioId: p.id, name: p.name }
        }
        case 'edit': {
          const send: Record<string, unknown> = {}
          if ('name' in body) send.name = body.name
          if ('description' in body) send.description = body.description
          if ('currency' in body) send.currency = body.currency
          const p = await api.patch<{ id: string; name: string }>(`/portfolios/${id}`, { body: send })
          toast.success(i18n.t('portfolios:results.saved', { name: p.name }))
          return { intent: 'edit', ok: true, portfolioId: p.id, name: p.name }
        }
        case 'delete': {
          const answer = await api.delete<{ snapshot: PortfolioSnapshot }>(`/portfolios/${id}`)
          return { intent: 'delete', ok: true, portfolioId: answer.snapshot.id, name: answer.snapshot.name, snapshot: answer.snapshot }
        }
        case 'restore': {
          const p = await api.post<{ id: string; name: string }>('/portfolios/restore', { body: { entry: body.snapshot } })
          toast.success(i18n.t('portfolios:results.restored', { name: p.name }))
          return { intent: 'restore', ok: true, portfolioId: p.id, name: p.name }
        }
        case 'move': {
          const answer = await api.post<{ moved: number; stocks: number }>(`/portfolios/${id}/move`, { body: { to: body.to } })
          const toName = str(body.toName)
          toast.success(i18n.t('portfolios:results.moved', { trades: i18n.t('portfolios:card.trades', { count: answer.moved }), name: toName }))
          return { intent: 'move', ok: true, portfolioId: str(body.portfolioId), toName, moved: answer.moved, stocks: answer.stocks }
        }
        default:
          return { intent: 'move', ok: false, message: i18n.t('portfolios:results.unknownAction') }
      }
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      const intent = body.intent
      if (intent === 'create' || intent === 'edit' || intent === 'delete' || intent === 'restore' || intent === 'move') {
        const fallback = {
          create: 'results.createFailed',
          edit: 'results.saveFailed',
          delete: 'results.deleteFailed',
          restore: 'results.restoreFailed',
          move: 'results.moveFailed',
        } as const
        return failure(intent, error, i18n.t(`portfolios:${fallback[intent]}`))
      }
      return { intent: 'move', ok: false, message: i18n.t('portfolios:results.unknownAction') }
    }
  }
