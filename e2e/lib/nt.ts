import { expect, type Locator, type Page } from '@playwright/test'
import { apiAs, newUser, openSignedIn, psql, settled, th, us, type Api, type NoteDoc, type SavedNote, type SavedStock, type TestUser } from './sl.ts'

export { apiRequests, pageOverflow } from './st.ts'

/** Dataset NT-A: ADBE with three notes, PTT with notes, KO with none; 12 notes in all. Every call makes a new investor. */
export type NtSeed = {
  user: TestUser
  api: Api
  adbe: SavedStock
  ptt: SavedStock
  ko: SavedStock
  notes: Record<string, SavedNote>
}

export const text = (s: string, marks?: { type: string; attrs?: Record<string, unknown> }[]) => (marks ? { type: 'text', text: s, marks } : { type: 'text', text: s })
export const doc = (s: string): NoteDoc => ({ type: 'doc', content: [{ type: 'paragraph', ...(s ? { content: [text(s)] } : {}) }] })
export const EMPTY: NoteDoc = { type: 'doc', content: [{ type: 'paragraph' }] }
/** Notes for the long-text cases: the sentence repeated to `n` characters. */
export const longText = (n: number) => 'word '.repeat(Math.ceil(n / 5)).slice(0, n)

const must = async <T extends { id?: string }>(res: Promise<{ status: number; body: T }>): Promise<T> => {
  const r = await res
  if (r.status >= 300) throw new Error(`nt seed call -> ${r.status} ${JSON.stringify(r.body)}`)
  return r.body
}

export async function seedNtA(user?: TestUser): Promise<NtSeed> {
  const owner = user ?? (await newUser('e2e-nt'))
  const api = await apiAs(owner)
  const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc.' }))
  const ptt = await api.stock(th('PTT', { name: 'PTT PCL', exchange: 'SET' }))
  const ko = await api.stock(us('KO', { name: 'Coca-Cola Company' }))
  const notes: Record<string, SavedNote> = {}
  const add = async (key: string, stockId: string, title: string, body: NoteDoc) => (notes[key] = await must(api.addNote(stockId, { title, body })))
  await add('val', adbe.id, 'Valuation notes', doc('FCF yield 4.1%'))
  await add('map', adbe.id, 'Competitive map vs Canva', doc('Canva wins SMB, Adobe wins enterprise'))
  const q3 = await add('q3', adbe.id, 'Q3 earnings call', doc('Digital Media ARR up 11%'))
  await add('refinery', ptt.id, 'Refinery margins', doc('GRM recovered to 6 USD per barrel'))
  await add('ptt2', ptt.id, 'Gas separation plant', doc('Capacity up 10%'))
  await add('ptt3', ptt.id, 'Dividend policy', doc('Payout 30-40% of net profit'))
  // filler on the two stocks, so the Notes page has a dozen rows
  for (let i = 1; i <= 6; i++) await add(`f${i}`, i % 2 ? adbe.id : ptt.id, `Filler note ${i}`, doc(`filler body ${i}`))
  await api.pinNote(notes['refinery']!.id, true)
  await api.pinNote(q3.id, true)
  // an edit makes the Edited mark show on the Q3 note
  notes['q3'] = await must(api.patchNote(q3.id, { title: 'Q3 earnings call' , body: doc('Digital Media ARR up 11% year on year') }))
  return { user: owner, api, adbe, ptt, ko, notes }
}

/** A user with one stock and no notes. */
export async function seedNtB(user?: TestUser) {
  const owner = user ?? (await newUser('e2e-nt'))
  const api = await apiAs(owner)
  const adbe = await api.stock(us('ADBE', { name: 'Adobe Inc.' }))
  return { user: owner, api, adbe }
}

/** SQL-seeds `count` notes of about `size` characters over `stocks`, in one statement (NT-C, NT-I, NT-D). */
export function seedBulk(userId: string, stockIds: string[], count: number, size = 2000, prefix = 'Bulk') {
  const body = JSON.stringify(doc(longText(size))).replace(/'/g, "''")
  const textBody = longText(size)
  const ids = `array[${stockIds.map((s) => `'${s}'::uuid`).join(',')}]`
  const r = psql(
    `insert into app.notes (user_id, stock_id, title, body, body_text, updated_at)
     select '${userId}', (${ids})[1 + g % ${stockIds.length}], '${prefix} ' || g, '${body}'::jsonb, '${textBody}', now() - g * interval '1 minute' from generate_series(1, ${count}) g;`,
  )
  if (r.status !== 0) throw new Error(`seedBulk failed: ${r.err}`)
}

// ---- page helpers -------------------------------------------------------------------------

export const NOTES_HEADING = /^(Notes|บันทึก)$/
export const notesCard = (page: Page): Locator => page.locator('[data-slot="card"]').filter({ has: page.getByRole('heading', { level: 2, name: NOTES_HEADING }) })
export const noteRow = (page: Page, title: string | RegExp): Locator => notesCard(page).locator('[data-note-row]').filter({ hasText: title })
export const sheetOf = (page: Page): Locator => page.getByRole('dialog').first()
/** The editable area of the editor in a dialog or the detail pane (its accessible name is the form's "Note" label). */
export const editorOf = (scope: Page | Locator): Locator => scope.getByRole('textbox', { name: /^(Note|บันทึก)$/ })
export const titleField = (scope: Page | Locator): Locator => scope.getByRole('textbox', { name: /^(Title|ชื่อเรื่อง)$/ })
export const saveButton = (scope: Page | Locator): Locator => scope.getByRole('button', { name: /^(Save note|บันทึก)$/ })
export const tool = (scope: Page | Locator, name: string): Locator => scope.getByRole('toolbar').getByRole('button', { name, exact: true })

export async function openNtStock(page: Page, user: TestUser, stockId: string, search = '') {
  await openSignedIn(page, user, `/stocks/${stockId}${search}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: NOTES_HEADING })).toBeVisible()
  await settled(page)
}

export async function openNotesPage(page: Page, user: TestUser, path = '/notes') {
  await openSignedIn(page, user, path)
  // the phone not-found detail has no h1 (F-NT-6), so any heading, status or link of the page body counts as loaded
  await expect(page.getByRole('main').getByRole('heading').or(page.getByRole('main').getByRole('status')).first()).toBeVisible()
  await settled(page)
}

/** Types into the ProseMirror editable the way a user does; `insertText` for long text. */
export async function typeBody(page: Page, scope: Page | Locator, body: string, opts: { fast?: boolean } = {}) {
  const box = editorOf(scope)
  await expect(box).toBeVisible()
  await box.click()
  if (opts.fast) await page.keyboard.insertText(body)
  else await page.keyboard.type(body)
}

/** The notes list of `/notes` (a nav of links). */
export const listNav = (page: Page): Locator => page.getByRole('navigation', { name: /^(Notes|บันทึก)$/ })
export const listItem = (page: Page, title: string | RegExp): Locator =>
  typeof title === 'string' ? listNav(page).locator('[data-note-row]').filter({ has: page.getByText(title, { exact: true }) }) : listNav(page).locator('[data-note-row]').filter({ hasText: title })
export const searchBox = (page: Page): Locator => page.getByRole('searchbox', { name: /^(Search notes|ค้นหาบันทึก)$/ })
export const toastOf = (page: Page, text: string | RegExp) => page.locator('[data-sonner-toast]').filter({ hasText: text })
export const addNoteButton = (page: Page) => notesCard(page).getByRole('button', { name: /^(Add note|Add the first note|เพิ่มบันทึก|เพิ่มบันทึกแรก)$/ })

/** Adds a note through the form (title, then the body typed), and waits for the read view of the saved note. */
export async function addNoteViaUi(page: Page, title: string, body: string) {
  await addNoteButton(page).first().click()
  const sheet = sheetOf(page)
  await titleField(sheet).fill(title)
  if (body) await typeBody(page, sheet, body)
  await saveButton(sheet).click()
  await expect(sheet.getByRole('heading', { level: 2, name: title })).toBeVisible()
  return sheet
}

/** The Chromium DevTools Protocol IME composition, for the Thai typing case. */
export async function imeCompose(page: Page, steps: string[]) {
  const cdp = await page.context().newCDPSession(page)
  for (const step of steps) await cdp.send('Input.imeSetComposition', { text: step, selectionStart: step.length, selectionEnd: step.length })
  await cdp.send('Input.insertText', { text: steps[steps.length - 1] as string })
}

export const bodyText = (n: SavedNote) => JSON.stringify(n.body)

export const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] as number
export const frame = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))

// ---- screen states for axe, overflow and Thai (TC-E-2866..2871) ---------------------------

export type NtState = { name: string; fresh?: boolean; modal?: boolean; viewport?: { width: number; height: number }; run: (page: Page, c: NtSeed) => Promise<void> }
const stock = (search = '') => (p: Page, c: NtSeed) => openNtStock(p, c.user, c.adbe.id, search)
const row = (p: Page, title: string) => noteRow(p, title).first()

export const NT_STATES: NtState[] = [
  { name: 'section-filled', run: stock() },
  {
    name: 'section-empty',
    run: async (p, c) => openNtStock(p, c.user, c.ko.id),
  },
  {
    name: 'section-error',
    run: async (p, c) => {
      await p.route(/\/api\/stocks\/[^/]+\/notes$/, (r) => r.fulfill({ status: 500, contentType: 'application/problem+json', body: JSON.stringify({ code: 'internal', status: 500, title: 'Internal Server Error', type: 'x' }) }))
      await openSignedIn(p, c.user, `/stocks/${c.adbe.id}`)
      await expect(notesCard(p).getByRole('alert')).toBeVisible()
    },
  },
  {
    name: 'sheet-read',
    modal: true,
    run: async (p, c) => {
      await stock()(p, c)
      await row(p, 'Valuation notes').click()
      await expect(sheetOf(p).getByRole('heading', { level: 2, name: 'Valuation notes' })).toBeVisible()
    },
  },
  {
    name: 'sheet-edit',
    modal: true,
    fresh: true,
    run: async (p, c) => {
      await stock()(p, c)
      await row(p, 'Valuation notes').click()
      await sheetOf(p).getByRole('button', { name: /^(Edit|แก้ไข)$/ }).click()
      await expect(editorOf(sheetOf(p))).toBeVisible()
    },
  },
  {
    name: 'sheet-new',
    modal: true,
    fresh: true,
    run: async (p, c) => {
      await stock()(p, c)
      await addNoteButton(p).first().click()
      await expect(editorOf(sheetOf(p))).toBeVisible()
    },
  },
  {
    name: 'link-popover',
    modal: true,
    fresh: true,
    run: async (p, c) => {
      await stock()(p, c)
      await row(p, 'Valuation notes').click()
      await sheetOf(p).getByRole('button', { name: /^(Edit|แก้ไข)$/ }).click()
      await expect(editorOf(sheetOf(p))).toBeVisible()
      await sheetOf(p).getByRole('toolbar').getByRole('button', { name: /^(Link|ลิงก์|ลิงก)/ }).click()
      await expect(p.getByRole('textbox', { name: /^(Address|ที่อยู่)$/ })).toBeVisible()
    },
  },
  {
    name: 'discard-dialog',
    modal: true,
    fresh: true,
    run: async (p, c) => {
      await stock()(p, c)
      await addNoteButton(p).first().click()
      await titleField(sheetOf(p)).fill('Unsaved title')
      await p.keyboard.press('Escape')
      await expect(p.getByRole('alertdialog')).toBeVisible()
    },
  },
  {
    name: 'delete-dialog',
    modal: true,
    fresh: true,
    run: async (p, c) => {
      await stock()(p, c)
      await row(p, 'Valuation notes').click()
      await sheetOf(p).getByRole('button', { name: /^(More actions for|การทำงานเพิ่มเติมสำหรับ)/ }).click()
      await p.getByRole('menuitem', { name: /^(Delete note|ลบบันทึก)/ }).click()
      await expect(p.getByRole('alertdialog')).toBeVisible()
    },
  },
  {
    name: 'delete-stock-dialog',
    modal: true,
    run: async (p, c) => {
      await stock()(p, c)
      await p.getByRole('button', { name: /^(More actions|การดำเนินการเพิ่มเติม)$/ }).click()
      await p.getByRole('menuitem', { name: /^(Delete|ลบ)/ }).click()
      await expect(p.getByRole('alertdialog')).toBeVisible()
    },
  },
  { name: 'notes-open', run: async (p, c) => openNotesPage(p, c.user, `/notes/${c.notes['q3']!.id}`) },
  { name: 'notes-none-chosen', run: async (p, c) => openNotesPage(p, c.user, '/notes') },
  {
    name: 'notes-no-notes',
    run: async (p) => {
      const b = await seedNtB()
      await openNotesPage(p, b.user, '/notes')
    },
  },
  { name: 'notes-no-results', run: async (p, c) => openNotesPage(p, c.user, '/notes?q=zzzzqqqq') },
  { name: 'notes-not-found', run: async (p, c) => openNotesPage(p, c.user, '/notes/0192f0a0-0000-7000-8000-00000000dead') },
  {
    name: 'notes-editing',
    fresh: true,
    run: async (p, c) => {
      await openNotesPage(p, c.user, `/notes/${c.notes['q3']!.id}`)
      await p.getByRole('button', { name: /^(Edit|แก้ไข)$/ }).click()
      await expect(editorOf(p)).toBeVisible()
    },
  },
  { name: 'notes-phone-list', viewport: { width: 360, height: 740 }, run: async (p, c) => openNotesPage(p, c.user, '/notes') },
  { name: 'notes-phone-detail', viewport: { width: 360, height: 740 }, run: async (p, c) => openNotesPage(p, c.user, `/notes/${c.notes['q3']!.id}`) },
]

/** The seed of the walkers: NT-A, and ADBE etc. as above (a user with no notes is `seedNtB`, used by the empty-page cases). */
export const seedNtStates = () => seedNtA()
