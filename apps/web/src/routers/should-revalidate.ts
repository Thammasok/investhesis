import type { ShouldRevalidateFunction } from 'react-router'

/** When the last `popstate` fired. It runs before the router's own listener, so a loader asked in the same turn can tell a history step. */
let lastPopAt = -Infinity
if (typeof window !== 'undefined') window.addEventListener('popstate', () => (lastPopAt = performance.now()), { capture: true })
const justStepped = () => performance.now() - lastPopAt < 50

/**
 * Re-read a page's data only after a form submission or when the path changes. The view state
 * (sort, search, filters, grouping) lives in the query string and is applied in the browser, so
 * changing only the query must send no request (NFR-001).
 *
 * A history step (Back or Forward) onto the very address the page is already on re-reads too (F-VC-4): that is what Forward is
 * when a Back was still loading its page. The Back had cancelled the re-read after a save, so the data on screen was the one
 * from before the save, and the router saw neither a submit nor a path change. Only a history step counts: the pages also write
 * their own address (`replace`) with the same text, which must send no request.
 */
export const revalidateOnSubmitOrPathChange: ShouldRevalidateFunction = ({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}) =>
  formMethod || (currentUrl.href === nextUrl.href && justStepped()) || currentUrl.pathname !== nextUrl.pathname ? defaultShouldRevalidate : false

/**
 * `revalidateOnSubmitOrPathChange`, except that a save made while the browser is offline re-reads nothing: the write failed
 * and a re-read could only fail too, which would replace the page (and the dialog with the investor's text) by the error page.
 * A save the server answered with `ok: true` re-reads whatever `navigator.onLine` says: the server was reached, and the browser's
 * flag follows the machine's internet link, not the API (a dropped Wi-Fi left a page on its old data, TC-E-1333).
 */
export const revalidateOnSubmitWhenOnline: ShouldRevalidateFunction = (args) =>
  args.formMethod && typeof navigator !== 'undefined' && navigator.onLine === false && !answeredOk(args.actionResult)
    ? false
    : revalidateOnSubmitOrPathChange(args)

const answeredOk = (result: unknown) => typeof result === 'object' && result !== null && (result as { ok?: unknown }).ok === true

/**
 * For a page whose own `revalidate()` (a Retry button) must keep working: only a change of the query string, with no
 * form and the same path, reads nothing. The stock page keeps its trade table's sort and page in the query
 * (`tsort`, `tdir`, `tpage`), which the browser applies by itself (data-tables NFR-001). A `revalidate()` call has the
 * same address on both sides, so it still re-reads.
 */
export const revalidateUnlessQueryOnly: ShouldRevalidateFunction = ({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }) =>
  !formMethod && currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search ? false : defaultShouldRevalidate

/**
 * A cash write (`add-cash`, `edit-cash`, `delete-cash`, `restore-cash`, sent as JSON by the Cash tab and its dialogs). It changes
 * nothing the app shell or a page's own reads hold except the cash read of its portfolio, so only that route re-reads (portfolio-cash FR-009).
 */
export const isCashWrite = ({ formMethod, json }: { formMethod?: unknown; json?: unknown }): boolean =>
  Boolean(formMethod) && typeof json === 'object' && json !== null && /^(add|edit|delete|restore)-cash$/.test(String((json as { intent?: unknown }).intent))
