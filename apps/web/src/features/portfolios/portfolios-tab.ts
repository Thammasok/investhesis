/** The two sections of `/portfolios`: the Overview (the default, not written to the address) and the portfolio cards. */
export const PORTFOLIOS_TABS = ['overview', 'portfolios'] as const
export type PortfoliosTab = (typeof PORTFOLIOS_TABS)[number]

/** The tab asked for in the address (`tab=portfolios`); anything else, a bad value included, shows the Overview. */
export function readPortfoliosTab(params: URLSearchParams): PortfoliosTab {
  return params.get('tab') === 'portfolios' ? 'portfolios' : 'overview'
}

/** The query text after a switch: `tab` is set (not written for the Overview), every other parameter is kept. */
export function portfoliosTabSearch(params: URLSearchParams, tab: PortfoliosTab): string {
  const next = new URLSearchParams(params)
  if (tab === 'overview') next.delete('tab')
  else next.set('tab', tab)
  return next.toString()
}
