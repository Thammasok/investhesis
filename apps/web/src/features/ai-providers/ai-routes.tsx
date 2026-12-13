import { redirect, type RouteObject } from 'react-router'
import type { ApiClient } from '@/lib/api-client'
import type { RouteHandle } from '@/routers/route-handle'

/**
 * `/settings` (redirects to `/settings/ai`) and `/settings/ai`. The loader and action are attached in `lazy`,
 * so the page is its own chunk and gets the API client (ADR-008).
 */
export function aiSettingsRoute(api: ApiClient): RouteObject {
  return {
    path: 'settings',
    handle: { crumb: 'common:settings' } satisfies RouteHandle,
    children: [
      { index: true, loader: () => redirect('/settings/ai') },
      {
        path: 'ai',
        handle: { crumb: 'AI' } satisfies RouteHandle,
        lazy: async () => {
          const { Component, createAiLoader, createAiAction } = await import('./ai-lazy')
          return { Component, loader: createAiLoader(api), action: createAiAction(api) }
        },
      },
    ],
  }
}
