import { createBrowserRouter, redirect, useRouteLoaderData, type DataRouter, type LoaderFunction, type RouteObject } from 'react-router'
import { AppLayout } from '@/components/layout/app-layout'
import { PageSkeleton } from '@/components/page-skeleton'
import { AuthLayout } from '@/components/layout/auth-layout'
import type { AuthClient } from '@/features/auth/auth-client'
import { AuthClientProvider } from '@/features/auth/auth-client-provider'
import { loadCurrentUser, type AppLoaderData } from '@/features/auth/current-user'
import { createGuards, sessionEndedHandler } from '@/features/auth/guards'
import { createAuthLoaders } from '@/features/auth/loaders'
import { chainsRoute } from '@/features/chains/chains-routes'
import { aiSettingsRoute } from '@/features/ai-providers/ai-routes'
import { concentrationRoute } from '@/features/concentration/concentration-routes'
import { importExportRoute } from '@/features/imports/imports-routes'
import { portfoliosRoutes } from '@/features/portfolios/portfolios-routes'
import { notesRoutes } from '@/features/notes/notes-routes'
import { listsRoutes } from '@/features/lists/lists-routes'
import { stocksRoutes } from '@/features/stocks/stocks-routes'
import { AccountSaverProvider } from '@/lib/account-saver'
import { createAccountPreferencesSync } from '@/lib/sync-account-preferences'
import { createApiClient, type ApiClient } from '@/lib/api-client'
import { ConfirmFailed, ConfirmingScreen } from '@/features/auth/components/confirming'
import { RouteError } from '@/views/route-error'
import type { RouteHandle } from './route-handle'
import { APP_ROUTE_ID } from './route-ids'
import { isCashWrite } from './should-revalidate'

const NOTES_AREA = /^\/notes(\/|$)/

/**
 * The route table. Each page lives in `src/views/` and exports `Component`, so `lazy` makes
 * every page its own chunk. `handle.crumb` labels a route in the header breadcrumb.
 */
export function createRoutes(
  authClient: AuthClient,
  { apiClient = createApiClient({ authClient, onSessionEnded: () => {} }) }: { apiClient?: ApiClient } = {},
): RouteObject[] {
  const { requireSession, redirectIfSignedIn } = createGuards(authClient)
  const authLoaders = createAuthLoaders(authClient)
  const accountPreferences = createAccountPreferencesSync()
  // A guest page that finds no session means signed out: the next sign-in reads the saved language again.
  const guestLoader: LoaderFunction = async (args) => {
    const result = await redirectIfSignedIn(args)
    accountPreferences.reset()
    return result
  }
  // The pages under /auth read the client from context; the layout route supplies it.
  const AuthShell = () => (
    <AuthClientProvider client={authClient}>
      <AuthLayout />
    </AuthClientProvider>
  )
  // The signed-in area reads the client too (sign out, change password).
  const AppShell = () => {
    const data = useRouteLoaderData(APP_ROUTE_ID) as AppLoaderData | undefined
    const saver = data?.userId ? { api: apiClient, userId: data.userId } : null
    return (
      <AuthClientProvider client={authClient}>
        <AccountSaverProvider value={saver}>
          <AppLayout />
        </AccountSaverProvider>
      </AuthClientProvider>
    )
  }
  return [
    {
      // Sign-in pages, outside the signed-in area so its future guard never applies to them.
      path: '/auth',
      Component: AuthShell,
      ErrorBoundary: RouteError,
      children: [
        { index: true, loader: () => redirect('/auth/sign-in') },
        { path: 'sign-in', loader: guestLoader, lazy: () => import('@/views/sign-in') },
        { path: 'check-email', lazy: () => import('@/views/check-email') },
        // Email-link pages are not guest pages: a recovery link makes a signed-in session.
        {
          path: 'confirm',
          loader: authLoaders.confirm,
          HydrateFallback: ConfirmingScreen,
          Component: ConfirmFailed,
        },
        { path: 'link-expired', loader: authLoaders.linkExpired, lazy: () => import('@/views/link-expired') },
        { path: 'forgot-password', loader: guestLoader, lazy: () => import('@/views/forgot-password') },
        { path: 'reset-password', loader: authLoaders.resetPassword, lazy: () => import('@/views/reset-password') },
        // Any other /auth path (including the retired registration page) is not-found, signed in or out,
        // instead of falling through to the signed-in area's guard.
        { path: '*', lazy: () => import('@/views/not-found') },
      ],
    },
    {
      id: APP_ROUTE_ID,
      // Middleware, not a loader: matched loaders run in parallel, so only middleware stops a child
      // loader from calling the API before the visitor is known to be signed in.
      middleware: [requireSession],
      // The saved language is read beside /me, once per user (ADR-004); it never fails the area.
      loader: async (): Promise<AppLoaderData> => {
        const session = await authClient.getSession().catch(() => null)
        const userId = session?.user.id ?? null
        const [current] = await Promise.all([
          loadCurrentUser(apiClient, authClient),
          userId ? accountPreferences.sync(apiClient, userId) : undefined,
        ])
        return { ...current, userId }
      },
      // The menu's email changes only with the session, so a navigation within one page (a regroup on
      // /concentration changes only the query) does not read /me again; forms and page changes still do.
      // Picking another note on /notes (a path change inside the Notes page) reads nothing but that note either.
      shouldRevalidate: ({ currentUrl, nextUrl, formMethod, json, defaultShouldRevalidate }) =>
        isCashWrite({ formMethod, json }) || (!formMethod && (currentUrl.pathname === nextUrl.pathname || (NOTES_AREA.test(currentUrl.pathname) && NOTES_AREA.test(nextUrl.pathname))))
          ? false
          : defaultShouldRevalidate,
      Component: AppShell,
      // The first paint, while this loader and the page's own run in parallel (ux-design.md: Loading).
      HydrateFallback: PageSkeleton,
      ErrorBoundary: RouteError,
      children: [
        { index: true, loader: () => redirect('/stocks') },
        stocksRoutes(apiClient),
        {
          path: 'account',
          handle: { crumb: 'common:crumbs.account' } satisfies RouteHandle,
          lazy: () => import('@/views/account'),
        },
        aiSettingsRoute(apiClient),
        concentrationRoute(apiClient),
        chainsRoute(apiClient),
        listsRoutes(apiClient),
        notesRoutes(apiClient),
        portfoliosRoutes(apiClient),
        importExportRoute(apiClient),
        {
          path: '*',
          handle: { crumb: 'common:crumbs.notFound' } satisfies RouteHandle,
          lazy: () => import('@/views/not-found'),
        },
      ],
    },
  ]
}

export function createAppRouter(authClient: AuthClient) {
  // A session that ends mid-request (second 401) sends the visitor to sign-in; the router exists
  // only after the routes, so the client reaches it through this binding.
  let router: DataRouter | undefined
  const apiClient = createApiClient({
    authClient,
    onSessionEnded: (path) => (router ? sessionEndedHandler(router)(path) : undefined),
  })
  router = createBrowserRouter(createRoutes(authClient, { apiClient }))
  return router
}
