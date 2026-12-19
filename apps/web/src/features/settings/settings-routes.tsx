import { redirect, type RouteObject } from 'react-router'
import { aiSettingsRoute } from '@/features/ai-providers/ai-routes'
import type { ApiClient } from '@/lib/api-client'
import type { RouteHandle } from '@/routers/route-handle'

/**
 * The Settings area: `/settings` (redirects to `/settings/account`) with a left menu (`SettingsLayout`) around
 * Account, Preferences (language and theme) and AI providers. `/account`, the old address, redirects too.
 * The layout and each page are lazy, so none of them is in the entry chunk.
 */
export function settingsRoutes(api: ApiClient): RouteObject[] {
  return [
    { path: 'account', loader: () => redirect('/settings/account') },
    {
      path: 'settings',
      handle: { crumb: 'common:settings' } satisfies RouteHandle,
      lazy: async () => ({ Component: (await import('./settings-layout')).SettingsLayout }),
      children: [
        { index: true, loader: () => redirect('/settings/account') },
        {
          path: 'account',
          handle: { crumb: 'common:settingsNav.account' } satisfies RouteHandle,
          lazy: () => import('@/views/account'),
        },
        {
          path: 'preferences',
          handle: { crumb: 'common:settingsNav.preferences' } satisfies RouteHandle,
          lazy: () => import('@/views/preferences'),
        },
        aiSettingsRoute(api),
      ],
    },
  ]
}
