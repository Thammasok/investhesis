/** The single dynamic import of the ring (portfolios v1.2 ADR-004): Recharts stays out of the entry chunk. */
export const loadRing = () => import('./portfolio-ring')
