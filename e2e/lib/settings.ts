import { expect, type Page } from '@playwright/test'
import { newUser, openSignedIn, settled, type TestUser } from './sl.ts'

/** The Settings area (`/settings/*`): a left menu (a row at 360 px) beside Account, Preferences and AI providers. */
export type SettingsSeed = { user: TestUser }
export type SettingsState = { name: string; fresh?: boolean; run: (page: Page, c: SettingsSeed) => Promise<void> }

export const seedSettings = async (): Promise<SettingsSeed> => ({ user: await newUser('e2e-set') })

export const settingsNav = (page: Page) => page.getByRole('navigation', { name: /^(Settings|การตั้งค่า)$/ })

const open = (path: string, h1: RegExp) => async (page: Page, c: SettingsSeed) => {
  await openSignedIn(page, c.user, path)
  await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible()
  await expect(settingsNav(page)).toBeVisible()
  await settled(page)
}

/** Every page of the area, read only: nothing here writes data, so the worker seed is shared. */
export const SETTINGS_STATES: SettingsState[] = [
  { name: 'account', run: open('/settings/account', /^(Account|บัญชี)$/) },
  { name: 'preferences', run: open('/settings/preferences', /^(Preferences|การกำหนดค่า)$/) },
  { name: 'ai', run: open('/settings/ai', /^(AI providers|ผู้ให้บริการ AI)$/) },
]
