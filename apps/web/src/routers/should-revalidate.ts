import type { ShouldRevalidateFunction } from 'react-router'

/**
 * Re-read a page's data only after a form submission or when the path changes. The view state
 * (sort, search, filters, grouping) lives in the query string and is applied in the browser, so
 * changing only the query must send no request (NFR-001).
 */
export const revalidateOnSubmitOrPathChange: ShouldRevalidateFunction = ({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}) => (formMethod || currentUrl.pathname !== nextUrl.pathname ? defaultShouldRevalidate : false)

/**
 * `revalidateOnSubmitOrPathChange`, except that a save made while the browser is offline re-reads nothing: the write failed
 * and a re-read could only fail too, which would replace the page (and the dialog with the investor's text) by the error page.
 */
export const revalidateOnSubmitWhenOnline: ShouldRevalidateFunction = (args) =>
  args.formMethod && typeof navigator !== 'undefined' && navigator.onLine === false ? false : revalidateOnSubmitOrPathChange(args)
