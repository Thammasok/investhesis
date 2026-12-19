import type { RouteObject } from 'react-router'
import type { ApiClient } from '@/lib/api-client'
import type { RouteHandle } from '@/routers/route-handle'

/**
 * `/settings/ai`, a child of the Settings area (`features/settings/settings-routes.tsx`). The loader and action
 * are attached in `lazy`, so the page is its own chunk and gets the API client (ADR-008).
 */
export function aiSettingsRoute(api: ApiClient): RouteObject {
  return {
    path: 'ai',
    handle: { crumb: 'common:settingsNav.ai' } satisfies RouteHandle,
    lazy: async () => {
      const { Component, createAiLoader, createAiAction } = await import('./ai-lazy')
      return { Component, loader: createAiLoader(api), action: createAiAction(api) }
    },
  }
}
