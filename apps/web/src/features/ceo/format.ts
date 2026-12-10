export const NOTE_CLAMP_LINES = 2
export const NOTE_CLAMP_CHARS = 160

/** The Show more rule is on the text, not on measured height, so it behaves the same in every browser and test. */
export const needsClamp = (note: string): boolean =>
  note.split('\n').length > NOTE_CLAMP_LINES || [...note].length > NOTE_CLAMP_CHARS

/** The browser's calendar year: the strict upper bound of a row (the API only refuses years after UTC+14). */
export const localYear = (now: Date = new Date()): number => now.getFullYear()

/** The year a new row starts with: the latest saved year + 1 capped at the current year, else the current year. */
export function defaultYear(years: readonly number[], currentYear: number): number {
  return years.length === 0 ? currentYear : Math.min(Math.max(...years) + 1, currentYear)
}
