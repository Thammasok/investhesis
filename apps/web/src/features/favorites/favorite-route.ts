import { redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type RouteObject } from 'react-router'
import { i18n } from '@/i18n/i18n'
import { problemText } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'
import { favoriteOverlay } from './favorite-overlay'

/** What the star's action answers. `unauthorized` is a 401: the api client already ends the session, so no toast. */
export type FavoriteResult =
  | { ok: true; favorite: boolean }
  | { ok: false; message: string; unauthorized: boolean }

/**
 * The action-only route `/stocks/:id/favorite` (favorite-stocks ADR-004): the star on the table and on
 * the stock page both submit to it. A visit to the address goes to the stock. The answer is written to
 * the overlay here, so it survives the page that sent the request.
 */
export function favoriteRoute(api: ApiClient): RouteObject {
  return {
    path: 'favorite',
    loader: ({ params }: LoaderFunctionArgs) => redirect(`/stocks/${encodeURIComponent(params.id ?? '')}`),
    action: async ({ request, params }: ActionFunctionArgs): Promise<FavoriteResult> => {
      const id = params.id ?? ''
      const wanted = String((await request.formData()).get('favorite')) === 'true'
      try {
        const answer = await api.put<{ id: string; favorite: boolean }>(`/stocks/${encodeURIComponent(id)}/favorite`, {
          body: { favorite: wanted },
        })
        favoriteOverlay.answer(id, answer.favorite)
        return { ok: true, favorite: answer.favorite }
      } catch (error) {
        if (!(error instanceof ApiError)) throw error
        return { ok: false, message: problemText(error, i18n.t), unauthorized: error.status === 401 }
      }
    },
  }
}
