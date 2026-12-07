import { expect, test, type Page } from '@playwright/test'
import { switchInPlace } from './lib/i18n.ts'
import { noHorizontalScroll } from './lib/sl.ts'
import { authThemeButton, intersects } from './lib/ut.ts'

// ui-theme v1.0 T-005 (TC-E-1861): the auth header with the theme button, at three widths, in both languages.
test.use({ locale: 'en-US', colorScheme: 'light', actionTimeout: 15_000 })

const PAGES = ['/auth/sign-in', '/auth/forgot-password', '/auth/check-email', '/auth/link-expired', '/auth/reset-password']
const SIZES = [
  { width: 1280, height: 800 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
]

async function parts(page: Page) {
  const box = async (l: ReturnType<Page['locator']>) => (await l.boundingBox()) as { x: number; y: number; width: number; height: number }
  return {
    brand: await box(page.getByRole('link', { name: /Investhesis/ })),
    theme: await box(authThemeButton(page)),
    language: await box(page.getByRole('radiogroup', { name: /^(Language|ภาษา)$/ })),
  }
}

for (const lng of ['en', 'th'] as const) {
  for (const size of SIZES) {
    test(`TC-E-1861: the auth header fits at ${size.width}x${size.height} in ${lng}`, async ({ page }) => {
      test.setTimeout(90_000)
      await page.setViewportSize(size)
      for (const path of PAGES) {
        const where = `${path} @ ${size.width} ${lng}`
        await page.goto(path)
        await expect(page.getByRole('link', { name: /Investhesis/ })).toBeVisible()
        if (lng === 'th') await switchInPlace(page, 'th')
        expect(await noHorizontalScroll(page), `${where}: no sideways scroll`).toBe(true)

        const { brand, theme, language } = await parts(page)
        for (const [name, b] of Object.entries({ brand, theme, language })) {
          expect(b.x, `${where}: ${name} inside left`).toBeGreaterThanOrEqual(0)
          expect(b.x + b.width, `${where}: ${name} inside right`).toBeLessThanOrEqual(size.width + 0.5)
        }
        expect(theme.width, `${where}: theme button width`).toBeGreaterThanOrEqual(24)
        expect(theme.height, `${where}: theme button height`).toBeGreaterThanOrEqual(24)
        expect(intersects(brand, theme) || intersects(brand, language) || intersects(theme, language), `${where}: no overlap`).toBe(false)
        if (size.width >= 360) {
          expect(Math.abs(theme.y + theme.height / 2 - (language.y + language.height / 2)), `${where}: one line`).toBeLessThan(8)
          expect(Math.abs(brand.y + brand.height / 2 - (theme.y + theme.height / 2)), `${where}: brand on the same line`).toBeLessThan(12)
        }

        await authThemeButton(page).click()
        const menu = await page.getByRole('menu').boundingBox()
        expect(menu, `${where}: menu opens`).not.toBeNull()
        expect(menu!.x, `${where}: menu inside left`).toBeGreaterThanOrEqual(-0.5)
        expect(menu!.x + menu!.width, `${where}: menu inside right`).toBeLessThanOrEqual(size.width + 0.5)
        expect(menu!.y + menu!.height, `${where}: menu inside bottom`).toBeLessThanOrEqual(size.height + 0.5)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('menu')).toBeHidden()
      }
    })
  }
}
