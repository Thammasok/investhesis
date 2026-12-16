/** The legend colour of a slice: `--chart-1..8`, and `muted-foreground` for Other (colorIndex 0). */
export const swatch = (slice: { colorIndex: number }) => (slice.colorIndex === 0 ? 'var(--muted-foreground)' : `var(--chart-${slice.colorIndex})`)
