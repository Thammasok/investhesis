import { expect, type Page } from '@playwright/test'
import { settled } from './sl.ts'
import { pick, openSheet, closeSheet } from './sfe.ts'

/** Opens /stocks, ticks Operator in the CEO style section of the Filters sheet and closes it (a typed text never enters the address). */
export async function openSheetFilter(page: Page) {
  await page.goto('/stocks')
  await settled(page)
  await openSheet(page)
  await pick(page, 'CEO style', /^Operator, /)
  await closeSheet(page)
  expect(page.url()).toContain('ceoStyle=operator')
}
