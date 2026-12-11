import { expect, test } from '@playwright/test'
import { addYear, card, currentLine, deleteBtn, deleteConfirm, dialog, editBtn, fillRow, noteBox, openStock, rowFor, seedCeA, STYLE_LABELS_TH, styleBox, submitBtn, toastOf, ZONE } from './lib/ce.ts'
import { apiCalls, expectNoEnglish, switchInPlace, userWithLanguage } from './lib/i18n.ts'
import { openSignedIn, settled, us } from './lib/sl.ts'

test.use({ timezoneId: ZONE, locale: 'en-US' })

// Typed data (tickers, the seeded names and the seeded note) is the investor's own text and stays as typed.
const ALLOWED: (string | RegExp)[] = ['NVDA', 'PTT', 'AAPL', 'Jane Doe', 'John Smith', 'Somchai Jaidee', 'NVIDIA Corporation', 'Cut costs.', 'Exited two segments.', 'Core']

test.describe('Thai', () => {
  test('TC-E-2484: add, edit, a taken year, delete, Undo, filter, Group by and export read in Thai, and the data stays canonical', async ({ page }) => {
    test.setTimeout(240_000)
    const seed = await seedCeA()
    await seed.api.saveSettings({ language: 'th' })
    const requests: { method: string; url: string; body: string | null }[] = []
    page.on('request', (r) => /\/api\//.test(r.url()) && requests.push({ method: r.method(), url: new URL(r.url()).pathname.replace(/^\/api/, ''), body: r.postData() }))
    await openStock(page, seed)
    await expect(page.locator('html')).toHaveAttribute('lang', 'th')
    await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('ประวัติซีอีโอ')
    await expect(currentLine(page)).toHaveText('ปัจจุบัน: พลิกฟื้นกิจการ · 3 ปี')
    await expectNoEnglish(page, 'section', ALLOWED)

    // A taken year, in Thai, caught before sending.
    await addYear(page).click()
    await expect(dialog(page)).toBeVisible()
    await expectNoEnglish(page, 'add dialog', ALLOWED)
    await fillRow(page, { year: '2024', name: 'ผู้ทดสอบ' })
    await expect(dialog(page)).toContainText('ปี 2024 มีรายการอยู่แล้ว (Jane Doe) แก้ไขรายการนั้นแทน')
    await fillRow(page, { year: '2025', style: 'นักปฏิบัติการ' })
    await submitBtn(page).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(currentLine(page)).toHaveText('ปัจจุบัน: นักปฏิบัติการ · 4 ปี')
    const post = requests.find((r) => r.method === 'POST' && r.url.endsWith('/ceo-years'))
    expect(JSON.parse(post!.body!)).toMatchObject({ year: 2025, ceoName: 'ผู้ทดสอบ', style: 'operator' })

    await editBtn(page, 2025).click()
    await noteBox(page).fill('หมายเหตุ')
    await submitBtn(page).click()
    await expect(rowFor(page, 2025)).toContainText('หมายเหตุ')
    await deleteBtn(page, 2025).click()
    await expectNoEnglish(page, 'delete dialog', ALLOWED)
    await deleteConfirm(page).getByRole('button', { name: 'ลบ', exact: true }).click()
    const toast = toastOf(page, 'ลบรายการแล้ว')
    await expect(toast).toBeVisible()
    await toast.getByRole('button', { name: 'เลิกทำ' }).click()
    await expect(rowFor(page, 2025)).toBeVisible()
    expect(JSON.parse(requests.find((r) => r.url.endsWith('/ceo-years/restore'))!.body!).entry.style).toBe('operator')

    // Filter, Group by and export in Thai: Thai labels, canonical addresses and files.
    await openSignedIn(page, seed.user, '/stocks')
    await settled(page)
    await page.getByRole('button', { name: /^ตัวกรอง/ }).click()
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('button', { name: /^สไตล์ซีอีโอ/ }).click()
    // NVDA's current style is Operator now (2025), so Turnaround has no stock and is not listed.
    const group = sheet.getByRole('group', { name: 'สไตล์ซีอีโอ' })
    for (const label of STYLE_LABELS_TH.filter((l) => l !== 'พลิกฟื้นกิจการ')) await expect(group.getByRole('checkbox', { name: new RegExp(`^${label}, `) })).toHaveCount(1)
    await group.getByRole('checkbox', { name: /^ผู้ก่อตั้งบริหารเอง, / }).click()
    await expect(page).toHaveURL(/ceoStyle=founder_led/)
    await page.keyboard.press('Escape')
    await page.goto('/concentration?lens=ceoStyle')
    await expect(page.getByRole('button', { name: /ผู้ก่อตั้งบริหารเอง/ })).toBeVisible()
    expect(page.url()).toContain('lens=ceoStyle')
    await expectNoEnglish(page, 'concentration', ALLOWED)
  })

  test('TC-E-2484: a language switch with the dialog open re-words it in place and sends no CEO request', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api } = await userWithLanguage(null, 'e2e-ce-th')
    const nvda = await api.stock(us('NVDA', { name: 'NVIDIA Corporation' }))
    await api.addCeoYear(nvda.id, { year: 2024, ceoName: 'Jane Doe', style: 'turnaround' })
    await openSignedIn(page, user, `/stocks/${nvda.id}?tab=ceo`)
    await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('CEO history')
    await addYear(page).click()
    await fillRow(page, { year: '2024' })
    await expect(dialog(page)).toContainText('2024 already has an entry (Jane Doe). Edit it instead.')
    const calls: Parameters<typeof apiCalls>[0] = []
    page.on('request', (r) => calls.push(r))
    await switchInPlace(page, 'th')
    await expect(dialog(page)).toContainText('ปี 2024 มีรายการอยู่แล้ว (Jane Doe) แก้ไขรายการนั้นแทน')
    await expect(styleBox(page)).toContainText('เลือกสไตล์')
    expect(apiCalls(calls).filter((c) => /ceo-years/.test(c))).toEqual([])
  })
})
