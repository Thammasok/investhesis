import type { ChainArea, ChainRestore, Relation } from '@investhesis/domain'
import type { ActionFunctionArgs } from 'react-router'
import { toast } from 'sonner'
import { readPortfolio, type Portfolio } from '@/features/stock-filters/portfolio'
import { i18n } from '@/i18n/i18n'
import { ApiError, type ApiClient } from '@/lib/api-client'

/** A chain as `GET /chains` returns it: `stockCount` counts every membership, not the view. */
export type ChainSummary = {
  id: string
  name: string
  description: string | null
  order: number
  stockCount: number
  createdAt: string
  updatedAt: string
}

/** `GET /relations`: relations between two saved stocks, and how many relations each stock has with outside companies. */
export type StockRelationsRead = { relations: Relation[]; outsideCounts: Record<string, number> }

export type ChainsData = Portfolio & { chains: ChainSummary[]; relations: StockRelationsRead }

/** Loader of `/chains`: the three reads of `/concentration` plus `GET /chains` and `GET /relations`, in parallel. Any failure is the route error page. */
export const createChainsLoader =
  (api: ApiClient) =>
  async (): Promise<ChainsData> => {
    const [portfolio, chains, relations] = await Promise.all([
      readPortfolio(api),
      api.get<{ chains: ChainSummary[] }>('/chains'),
      api.get<StockRelationsRead>('/relations'),
    ])
    return { ...portfolio, chains: chains.chains, relations }
  }

type Problem = { message: string; errors?: { path: string; message: string }[] }

/** What a dialog or the page gets back, by intent: success, or a problem the user can act on. */
export type ChainsActionResult =
  | { intent: 'create-chain'; ok: true; chainId: string; name: string }
  | ({ intent: 'create-chain'; ok: false; exists?: { id: string; name: string }; limit?: true } & Problem)
  | { intent: 'edit-chain'; ok: true; chainId: string; name: string; merged: boolean }
  | ({ intent: 'edit-chain'; ok: false; needsMerge?: { id: string; name: string; count: number; overlap: number }; gone?: true } & Problem)
  | { intent: 'move-chain'; ok: true; chainId: string; order: number }
  | ({ intent: 'move-chain'; ok: false } & Problem)
  | { intent: 'delete-chain'; ok: true; chainId: string; name: string; stockCount: number; snapshot: ChainRestore }
  | ({ intent: 'delete-chain'; ok: false; gone?: true } & Problem)
  | { intent: 'restore-chain'; ok: true; chainId: string; name: string; skipped: number }
  | ({ intent: 'restore-chain'; ok: false; nameTaken?: true } & Problem)
  | { intent: 'add-stocks'; ok: true; chainId: string; name: string; added: string[]; alreadyIn: string[]; area: ChainArea }
  | ({ intent: 'add-stocks'; ok: false; gone?: true; limit?: { stockIds: string[] } } & Problem)
  | { intent: 'undo-add'; ok: true; chainId: string; area: ChainArea }
  | ({ intent: 'undo-add'; ok: false } & Problem)
  | { intent: 'move-stock'; ok: true; chainId: string; stockId: string; ticker: string; area: ChainArea }
  | ({ intent: 'move-stock'; ok: false } & Problem)
  | { intent: 'remove-stock'; ok: true; chainId: string; stockId: string; ticker: string; name: string; area: ChainArea }
  | ({ intent: 'remove-stock'; ok: false } & Problem)
  | { intent: 'undo-remove'; ok: true; chainId: string; stockId: string; area: ChainArea }
  | ({ intent: 'undo-remove'; ok: false } & Problem)

/** A JSON body for `fetcher.submit` (its `SubmitTarget` type does not accept nested plain objects). */
export const asJson = (body: unknown): never => body as never

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number => (typeof v === 'number' ? v : 0)
const failed = () => i18n.t('chains:results.failed')

/** `POST /chains` etc. return their own error codes; the body of an ApiError carries `existingId` and friends. */
const bodyOf = (error: ApiError): Record<string, unknown> => (isRecord(error.body) ? error.body : {})

/**
 * Action of `/chains`. The intent comes in the JSON body (`create-chain`, `edit-chain`, `move-chain`,
 * `delete-chain`, `restore-chain`). Problems the user can act on come back as data; success toasts are
 * raised here (the delete toast, which carries Undo, is raised by the page), and the revalidated loader
 * regroups the page once.
 */
export const createChainsAction =
  (api: ApiClient) =>
  async ({ request }: ActionFunctionArgs): Promise<ChainsActionResult> => {
    const body: unknown = await request.json().catch(() => null)
    const unknown = { intent: 'move-chain', ok: false, message: i18n.t('chains:results.unknownAction') } as const
    if (!isRecord(body)) return unknown
    try {
      switch (body.intent) {
        case 'create-chain':
          return await create(api, body)
        case 'edit-chain':
          return await edit(api, body)
        case 'move-chain':
          return await move(api, body)
        case 'delete-chain':
          return await remove(api, body)
        case 'restore-chain':
          return await restore(api, body)
        case 'add-stocks':
          return await addStocks(api, body)
        case 'undo-add':
          return await undoAdd(api, body)
        case 'move-stock':
          return await moveStock(api, body)
        case 'remove-stock':
          return await removeStock(api, body)
        case 'undo-remove':
          return await undoRemove(api, body)
        default:
          return unknown
      }
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      return { intent: 'move-chain', ok: false, message: failed() }
    }
  }

async function create(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  const send: Record<string, unknown> = { name: body.name }
  if (typeof body.description === 'string') send.description = body.description
  try {
    const chain = await api.post<{ id: string; name: string }>('/chains', { body: send })
    toast.success(i18n.t('chains:results.created', { name: chain.name }))
    return { intent: 'create-chain', ok: true, chainId: chain.id, name: chain.name }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const b = bodyOf(error)
    if (error.status === 409 && error.code === 'chain_exists' && typeof b.existingId === 'string')
      return { intent: 'create-chain', ok: false, message: failed(), exists: { id: b.existingId, name: str(b.existingName) } }
    if (error.status === 409 && error.code === 'chain_limit') return { intent: 'create-chain', ok: false, message: failed(), limit: true }
    if (error.status === 400 && error.errors.length > 0) return { intent: 'create-chain', ok: false, message: failed(), errors: error.errors }
    return { intent: 'create-chain', ok: false, message: failed() }
  }
}

async function edit(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  const send: Record<string, unknown> = {}
  if ('name' in body) send.name = body.name
  if ('description' in body) send.description = body.description
  if (body.merge === true) send.merge = true
  try {
    const answer = await api.patch<{ chain: { id: string; name: string }; merged: unknown }>(`/chains/${str(body.chainId)}`, { body: send })
    const merged = answer.merged !== null && answer.merged !== undefined
    toast.success(
      merged
        ? i18n.t('chains:results.merged', {
            name: answer.chain.name,
            stocks: i18n.t('stocks:count', { count: num(body.total) }),
          })
        : i18n.t('chains:results.saved', { name: answer.chain.name }),
    )
    return { intent: 'edit-chain', ok: true, chainId: answer.chain.id, name: answer.chain.name, merged }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const b = bodyOf(error)
    if (error.status === 404) return { intent: 'edit-chain', ok: false, message: failed(), gone: true }
    if (error.status === 409 && error.code === 'chain_exists' && typeof b.existingId === 'string')
      return {
        intent: 'edit-chain',
        ok: false,
        message: failed(),
        needsMerge: { id: b.existingId, name: str(b.existingName), count: num(b.existingCount), overlap: num(b.overlap) },
      }
    if (error.status === 400 && error.errors.length > 0) return { intent: 'edit-chain', ok: false, message: failed(), errors: error.errors }
    return { intent: 'edit-chain', ok: false, message: failed() }
  }
}

async function move(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  try {
    const answer = await api.post<{ order: number }>(`/chains/${str(body.chainId)}/move`, { body: { direction: body.direction } })
    return { intent: 'move-chain', ok: true, chainId: str(body.chainId), order: answer.order }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const message = i18n.t('chains:results.moveFailed', { name: str(body.name) })
    toast.error(message)
    return { intent: 'move-chain', ok: false, message }
  }
}

async function remove(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  try {
    const snapshot = await api.delete<ChainRestore>(`/chains/${str(body.chainId)}`)
    return {
      intent: 'delete-chain',
      ok: true,
      chainId: str(body.chainId),
      name: snapshot.chain.name,
      stockCount: snapshot.members.length,
      snapshot,
    }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 404) return { intent: 'delete-chain', ok: false, message: failed(), gone: true }
    return { intent: 'delete-chain', ok: false, message: i18n.t('chains:results.deleteFailed') }
  }
}

async function restore(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  const snapshot = body.snapshot as ChainRestore
  const name = snapshot?.chain?.name ?? ''
  try {
    const answer = await api.post<{ chain: { id: string; name: string }; members: number; skipped: number }>('/chains/restore', { body: snapshot })
    toast.success(
      answer.skipped > 0
        ? i18n.t('chains:results.restoredSkipped', { name: answer.chain.name, count: answer.skipped })
        : i18n.t('chains:results.restored', { name: answer.chain.name }),
    )
    return { intent: 'restore-chain', ok: true, chainId: answer.chain.id, name: answer.chain.name, skipped: answer.skipped }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 409 && error.code === 'chain_exists') {
      const message = i18n.t('chains:results.restoreNameTaken', { name })
      toast.error(message)
      return { intent: 'restore-chain', ok: false, nameTaken: true, message }
    }
    const message = i18n.t('chains:results.restoreFailed', { name })
    toast.error(message)
    return { intent: 'restore-chain', ok: false, message }
  }
}

const AREAS: readonly ChainArea[] = ['Upstream', 'Midstream', 'Downstream', 'Integrated', 'NoPosition']
/** The API's position (`null` = none) as the area a stock sits in, and back. */
export const areaOfPosition = (position: unknown): ChainArea => (AREAS.includes(position as ChainArea) && position !== 'NoPosition' ? (position as ChainArea) : 'NoPosition')
export const positionOfArea = (area: ChainArea): Exclude<ChainArea, 'NoPosition'> | null => (area === 'NoPosition' ? null : area)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

async function addStocks(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  const area = areaOfPosition(body.position)
  try {
    const answer = await api.post<{ added: string[]; alreadyIn: string[] }>(`/chains/${str(body.chainId)}/stocks`, {
      body: { stockIds: strings(body.stockIds), position: body.position ?? null },
    })
    return { intent: 'add-stocks', ok: true, chainId: str(body.chainId), name: str(body.name), added: strings(answer.added), alreadyIn: strings(answer.alreadyIn), area }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const message = i18n.t('chains:add.failed')
    if (error.status === 404) return { intent: 'add-stocks', ok: false, message, gone: true }
    if (error.status === 409 && error.code === 'stock_chain_limit') return { intent: 'add-stocks', ok: false, message, limit: { stockIds: strings(bodyOf(error).stockIds) } }
    return { intent: 'add-stocks', ok: false, message }
  }
}

async function undoAdd(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  try {
    await api.post(`/chains/${str(body.chainId)}/stocks/remove`, { body: { stockIds: strings(body.stockIds) } })
    return { intent: 'undo-add', ok: true, chainId: str(body.chainId), area: areaOfPosition(body.position) }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const message = i18n.t('chains:results.undoFailed')
    toast.error(message)
    return { intent: 'undo-add', ok: false, message }
  }
}

async function moveStock(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  const area = areaOfPosition(body.position)
  try {
    await api.patch(`/chains/${str(body.chainId)}/stocks/${str(body.stockId)}`, { body: { position: positionOfArea(area) } })
    return { intent: 'move-stock', ok: true, chainId: str(body.chainId), stockId: str(body.stockId), ticker: str(body.ticker), area }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const message = i18n.t('chains:results.moveStockFailed', { ticker: str(body.ticker) })
    toast.error(message)
    return { intent: 'move-stock', ok: false, message }
  }
}

async function removeStock(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  try {
    const answer = await api.delete<{ position: unknown }>(`/chains/${str(body.chainId)}/stocks/${str(body.stockId)}`)
    return {
      intent: 'remove-stock',
      ok: true,
      chainId: str(body.chainId),
      stockId: str(body.stockId),
      ticker: str(body.ticker),
      name: str(body.name),
      area: areaOfPosition(answer?.position),
    }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const message = i18n.t('chains:results.removeStockFailed', { ticker: str(body.ticker) })
    toast.error(message)
    return { intent: 'remove-stock', ok: false, message }
  }
}

async function undoRemove(api: ApiClient, body: Record<string, unknown>): Promise<ChainsActionResult> {
  const area = areaOfPosition(body.position)
  try {
    await api.post(`/chains/${str(body.chainId)}/stocks`, { body: { stockIds: [str(body.stockId)], position: positionOfArea(area) } })
    return { intent: 'undo-remove', ok: true, chainId: str(body.chainId), stockId: str(body.stockId), area }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    const message = i18n.t('chains:results.undoFailed')
    toast.error(message)
    return { intent: 'undo-remove', ok: false, message }
  }
}
