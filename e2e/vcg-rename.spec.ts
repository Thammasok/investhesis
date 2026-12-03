import { expect, test, type Page, type Request } from '@playwright/test'
import { settled, toast, us } from './lib/sl.ts'
import { chainSummary, mergeDialog, nameBox, chainMenu, editChain, renameDialog, ZONE } from './lib/vc.ts'
import { openSignedIn } from './lib/sl.ts'
import { gnav, gpick, gview, openGraph, seedChainsDataset, stageFigures, viewMode } from './lib/vcg.ts'

test.use({ timezoneId: ZONE, actionTimeout: 15_000 })

const apiOnly = (page: Page) => {
  const seen: Request[] = []
  page.on('request', (r) => new URL(r.url()).pathname.startsWith('/api/') && seen.push(r))
  return seen
}
const params = (page: Page) => new URL(page.url()).searchParams
const label = (r: Request) => `${r.method()} ${new URL(r.url()).pathname.replace('/api', '')}`
const card = (page: Page, title: string) => page.getByRole('region', { name: title, exact: true })

test('TC-E-1110: rename from the graph header keeps the chain selected, with its toasts and recovery', async ({ page, browser }) => {
  test.setTimeout(300_000)
  const seed = await seedChainsDataset()
  await openGraph(page, seed.user)
  const before = await stageFigures(gview(page))

  // 1. rename with the keyboard alone
  const seen = apiOnly(page)
  await chainMenu(page, 'AI & Semis').focus()
  await page.keyboard.press('Enter') // opens the menu on Edit chain
  await page.keyboard.press('Enter')
  await expect(renameDialog(page)).toBeVisible()
  // The chain menu that opened the dialog closes with an animation. When its content unmounts, the menu sends focus
  // back to its trigger and the dialog's focus trap returns it to the name box with the text selected, so letters
  // typed before that are lost (finding F-VC-5, pinned below; under load the chain was saved as "mis"). Type once the
  // menu content has left the page and the name box has focus.
  await expect(page.locator('[data-slot="dropdown-menu-content"]')).toHaveCount(0)
  await expect(nameBox(page)).toBeFocused()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('AI and Semis')
  await page.keyboard.press('Enter')
  await expect(toast(page, 'Saved AI and Semis').first()).toBeVisible()
  await expect(gview(page)).toHaveAccessibleName('Graph of AI and Semis')
  const chainParam = params(page).get('chain')
  expect(chainParam).toBeNull() // the first chain is never written to the address
  expect(await stageFigures(gview(page))).toEqual(before)
  expect(seen.filter((r) => r.method() === 'PATCH').map(label)).toEqual([`PATCH /chains/${(await seed.api.chains()).find((c) => c.name === 'AI and Semis')?.id}`])
  const names = (await seed.api.stocks()).filter((s) => ['ASML', 'AMAT', 'TSM', 'NVDA', 'MSFT', 'INTC'].includes(s.ticker)).map((s) => s.valueChain)
  expect(new Set(names)).toEqual(new Set(['AI and Semis']))
  expect((await seed.api.stocks()).find((s) => s.ticker === 'BCP')?.valueChainPosition).toBeNull() // v2.0: a position of None is stored as no position
  expect((await seed.api.stocks()).find((s) => s.ticker === 'ASML')?.holding).toMatchObject({ shares: '2.0000' })

  // picks and switches send nothing
  const mark = seen.length
  await gpick(page, 'Oil & Gas').click()
  await viewMode(page, 'Lanes').click()
  // Graph is ignored while it still shows as pressed (by design), so wait for the switch to have taken Lanes.
  await expect(viewMode(page, 'Lanes')).toHaveAttribute('aria-pressed', 'true')
  await viewMode(page, 'Graph').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  expect(seen.length).toBe(mark)

  await gpick(page, 'AI and Semis').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of AI and Semis')

  // 4. a chain made elsewhere meanwhile: the 409 asks for the merge with the v1.0 wording
  await seed.api.stock(us('TGT', { name: 'Target Co', valueChain: 'Target', valueChainPosition: 'Upstream' }))
  await editChain(page, 'AI and Semis')
  await nameBox(page).fill('target')
  await renameDialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(mergeDialog(page).getByRole('heading', { name: /^Merge into "Target"\?/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(gview(page)).toBeVisible()

  // 5. the chain's stocks vanish elsewhere: 404, Close, the graph recovers
  for (const s of (await seed.api.stocks()).filter((s) => String(s.valueChain ?? '').toLowerCase() === 'ai and semis')) await seed.api.deleteStock(s.id)
  // v2.0: an emptied chain still exists; it is gone once it is deleted.
  await seed.api.deleteChain(((await seed.api.chains()).find((c) => c.name === 'AI and Semis'))?.id as string)
  await editChain(page, 'AI and Semis')
  await nameBox(page).fill('Chips')
  await renameDialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog').getByText('This chain no longer exists.')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(gview(page)).toBeVisible()
  await expect(gview(page)).not.toHaveAccessibleName(/ai and semis/i)
  await expect(gnav(page).getByRole('link', { name: /^ai and semis/i })).toHaveCount(0)

  // 6. merge Target into Oil & Gas from the Graph header: the re-read must land (F-6)
  await gpick(page, 'Target').click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Target')
  await editChain(page, 'Target')
  await nameBox(page).fill('Oil & Gas')
  await renameDialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(mergeDialog(page)).toBeVisible()
  await mergeDialog(page).getByRole('button', { name: /^Merge \d+ stocks$/ }).click()
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await expect(page.getByRole('heading', { level: 2, name: 'Oil & Gas' })).toBeFocused()
  await expect(chainSummary(card(page, 'Oil & Gas'))).toContainText('4 stocks')
  await expect(gnav(page).getByRole('link', { name: /^Target/ })).toHaveCount(0)
  // Oil & Gas is the only chain left, so it is the first and the address names no chain (F-3)
  expect(params(page).get('chain')).toBeNull()

  // 7. a case-only rename keeps the key, shows the new spelling and returns focus to Rename (F-6, F-3)
  const search = new URL(page.url()).search
  await editChain(page, 'Oil & Gas')
  await nameBox(page).fill('OIL & GAS')
  await renameDialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(renameDialog(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 2, name: 'OIL & GAS' })).toBeVisible()
  await expect(chainMenu(page, 'OIL & GAS')).toBeFocused()
  expect(new URL(page.url()).search).toBe(search)
  void browser
})

test('TC-E-1128: a chain deleted in another tab gives the 404, then the first remaining chain with the note until a pick', async ({ page }) => {
  test.setTimeout(240_000)
  const seed = await seedChainsDataset()
  await openGraph(page, seed.user, '&chain=oil%20%26%20gas')
  for (const s of (await seed.api.stocks()).filter((s) => s.valueChain === 'Oil & Gas')) await seed.api.deleteStock(s.id)
  // v2.0: an emptied chain still exists; it is gone once it is deleted.
  const oilChain = (await seed.api.chains()).find((c) => c.name === 'Oil & Gas')
  await seed.api.deleteChain(oilChain?.id as string)
  await editChain(page, 'Oil & Gas')
  await nameBox(page).fill('Energy')
  await renameDialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog').getByText('This chain no longer exists.')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()
  await expect(gnav(page).getByRole('link', { name: /^Oil & Gas/ })).toHaveCount(0)
  await expect(gview(page)).toHaveAccessibleName('Graph of AI & Semis')
  await expect(page.getByText(/The chosen chain is not in this view\. Showing AI & Semis\./)).toBeVisible()
  expect(params(page).get('chain')).toBe('oil & gas')
  await page.reload()
  await expect(page.getByText(/The chosen chain is not in this view/)).toBeVisible()
  await seed.api.stock(us('NEW1', { name: 'New Oil', valueChain: 'Oil & Gas', valueChainPosition: 'Upstream' }))
  await page.reload()
  await expect(gview(page)).toHaveAccessibleName('Graph of Oil & Gas')
  await expect(page.getByText(/The chosen chain is not in this view/)).toHaveCount(0)
  await settled(page)
  void openSignedIn
})

// Finding F-VC-5: when Edit chain is chosen from the chain menu, the menu's close animation ends after the dialog has
// opened; the menu then focuses its trigger (Radix onCloseAutoFocus) and the dialog's focus trap moves focus back to the
// name box with select(), so text typed during the animation is replaced by the next key. The animations are slowed
// to a twentieth through the DevTools protocol so the first half of the name is typed while the menu is still closing
// on every run (test-speed T-007; seen as "mis" and "I and Semis" on 6 workers).
test.fail('TC-E-1110 [F-VC-5]: a name typed while the chain menu is still closing is kept whole', async ({ page }) => {
  const seed = await seedChainsDataset()
  await openGraph(page, seed.user)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Animation.enable')
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.05 })

  await chainMenu(page, 'AI & Semis').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(renameDialog(page)).toBeVisible()
  await expect(nameBox(page)).toBeFocused()
  await expect(page.locator('[data-slot="dropdown-menu-content"]')).toHaveCount(1)
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('AI and')
  await expect(page.locator('[data-slot="dropdown-menu-content"]')).toHaveCount(0)
  await page.keyboard.type(' Semis')

  await expect(nameBox(page)).toHaveValue('AI and Semis')
})
