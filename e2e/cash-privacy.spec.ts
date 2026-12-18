import { expect, test } from '@playwright/test'
import { conversionReceived } from '../packages/domain/src/index.ts'
import { addEntry, balanceOf, CASH_NOTE_SENTINEL, ok, openCash, seedCashA } from './lib/cash.ts'
import { WEB_ORIGIN } from './lib/kit.ts'
import { API_ORIGIN, apiAs, newUser, openSignedIn, settled, type SavedPortfolio } from './lib/sl.ts'

test.use({ locale: 'en-US' })

test.describe('cash belongs to its investor', () => {
  test('TC-E-3217: another investor gets the not-found page for a portfolio address and sees only their own cash on the cards', async ({ page }) => {
    const mine = await seedCashA()
    const other = await newUser('e2e-cash-other')
    const otherApi = await apiAs(other)
    const theirs = (await ok(otherApi.addPortfolio({ name: 'Theirs', currency: 'THB' }))) as SavedPortfolio
    await ok(otherApi.addCash(theirs.id, { kind: 'deposit', date: '2026-11-20', currency: 'THB', amount: '123.45' }))

    await openSignedIn(page, other, `/portfolios/${mine.portfolios.DimeUsd.id}?tab=cash`)
    await expect(page.getByRole('heading', { name: /not found/i })).toBeVisible()
    await expect(page.getByText('12,500.00')).toHaveCount(0)
    await expect(page.getByText(CASH_NOTE_SENTINEL)).toHaveCount(0)

    await openSignedIn(page, other, '/portfolios?tab=portfolios')
    await settled(page)
    await expect(page.getByText('฿123.45 · $0.00')).toBeVisible()
    await expect(page.getByText('12,500.00')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 2, name: 'Dime USD', exact: true })).toHaveCount(0)

    // The API answers the same way for each write and read.
    const dime = mine.portfolios.DimeUsd.id
    const entry = mine.entries.salary.id
    expect((await otherApi.call('GET', `/portfolios/${dime}/cash`)).status).toBe(404)
    expect((await otherApi.addCash(dime, { kind: 'deposit', date: '2026-11-20', currency: 'USD', amount: '1' })).status).toBe(404)
    expect((await otherApi.patchCash(dime, entry, { amount: '1' })).status).toBe(404)
    expect((await otherApi.deleteCash(dime, entry)).status).toBe(404)
    expect((await mine.api.cash(dime)).balances).toEqual({ THB: '12500.0000', USD: '842.3091' })
  })
})

// The privacy sentinels of TC-E-3218. `zz-api-logs.spec.ts` (the final project) scans the whole API and dev-server log for them
// after every spec has run, so this test only has to type them in and prove the browser keeps them to itself.
const E3218 = { note: 'SENTINEL-NOTE-E3218', amount: '7777.7777', rate: '35.123456' } as const

test.describe('privacy of what is typed', () => {
  test('TC-E-3218: a note, an amount and a rate typed into the dialogs go only to our API, and are not kept in the browser storage', async ({ page }) => {
    test.setTimeout(120_000)
    const user = await newUser('e2e-cash-privacy')
    const api = await apiAs(user)
    const dime = (await ok(api.addPortfolio({ name: 'Dime', currency: 'USD' }))) as SavedPortfolio
    const origins = new Set<string>()
    page.on('request', (r) => {
      const url = new URL(r.url())
      if (/^https?:$/.test(url.protocol)) origins.add(url.origin)
    })
    await openCash(page, user, dime.id)
    await addEntry(page, 'Deposit', { currency: 'THB', amount: E3218.amount, note: E3218.note })
    await addEntry(page, 'Deposit', { currency: 'THB', amount: '20000' })
    await addEntry(page, 'Convert', { currency: 'THB', amount: E3218.amount, rate: E3218.rate })
    const received = conversionReceived('THB', E3218.amount, E3218.rate)
    await expect(balanceOf(page, 'THB')).toHaveText('฿20,000.00')
    const saved = (await api.cash(dime.id)).entries.find((e) => e.kind === 'conversion')!
    expect(saved).toMatchObject({ usd: received })
    expect(saved).toMatchObject({ thb: `-${E3218.amount}` })

    // Only the web server and the API were asked; nothing was written to the browser's storage.
    expect([...origins].filter((o) => o !== WEB_ORIGIN && o !== API_ORIGIN && !o.startsWith('http://127.0.0.1') && !o.startsWith('http://localhost'))).toEqual([])
    const stored = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }))
    for (const secret of [E3218.note, E3218.amount, E3218.rate, received]) expect(stored, secret).not.toContain(secret)
  })
})
