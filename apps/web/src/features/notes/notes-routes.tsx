import type { RouteObject, ShouldRevalidateFunction } from 'react-router'
import type { ApiClient } from '@/lib/api-client'
import type { RouteHandle } from '@/routers/route-handle'
import { NOTE_ROUTE_ID } from '@/routers/route-ids'
import type { NoteDetailData } from './notes-data'

const searchOf = (url: URL) => `${url.searchParams.get('q')?.trim() ?? ''}|${url.searchParams.getAll('stock')[0] ?? ''}`

/**
 * The list re-reads on a submit, a `revalidate()` (Retry), or when `q` or `stock` change; picking another note changes
 * only the path, which reads nothing here (design.md: Routes and data).
 */
export const revalidateNotesList: ShouldRevalidateFunction = ({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }) => {
  if (formMethod) return defaultShouldRevalidate
  if (searchOf(currentUrl) !== searchOf(nextUrl)) return true
  return currentUrl.pathname === nextUrl.pathname ? defaultShouldRevalidate : false
}

/**
 * The open note re-reads when its id changes, on a submit (a delete excepted: its note is gone and the page moves on) and on
 * `revalidate()`; a change of `q` or `stock` alone reads nothing.
 */
export const revalidateNote: ShouldRevalidateFunction = ({ currentParams, nextParams, currentUrl, nextUrl, formMethod, formData, defaultShouldRevalidate }) => {
  if (formMethod) return formData?.get('intent') === 'delete-note' ? false : defaultShouldRevalidate
  if (currentParams['noteId'] !== nextParams['noteId']) return true
  return currentUrl.href === nextUrl.href ? defaultShouldRevalidate : false
}

/** The `/notes` subtree: the page with the list, and `/notes/:noteId` as its detail pane. The page is its own lazy chunk. */
export function notesRoutes(api: ApiClient): RouteObject {
  // One instance for both routes, so a write through either drops the list's kept counts.
  let shared: Promise<ReturnType<typeof import('./notes-data').createNotesData>> | undefined
  const data = () => (shared ??= import('./notes-data').then((m) => m.createNotesData(api)))
  return {
    path: 'notes',
    handle: { crumb: 'common:crumbs.notes' } satisfies RouteHandle,
    shouldRevalidate: revalidateNotesList,
    lazy: async () => {
      const [{ notesLoader, notesAction }, view] = await Promise.all([data(), import('@/views/notes')])
      return { Component: view.Component, loader: notesLoader, action: notesAction }
    },
    children: [
      {
        id: NOTE_ROUTE_ID,
        path: ':noteId',
        handle: {
          crumb: (params, detail, t) => {
            const found = detail as NoteDetailData | undefined
            if (found && 'note' in found) return found.note.title
            return found && 'missing' in found ? String(t('common:crumbs.notFound')) : (params['noteId'] ?? '')
          },
        } satisfies RouteHandle,
        shouldRevalidate: revalidateNote,
        lazy: async () => {
          const [{ noteLoader, notesAction }, view] = await Promise.all([data(), import('@/views/note-detail')])
          return { Component: view.Component, loader: noteLoader, action: notesAction }
        },
      },
    ],
  }
}
