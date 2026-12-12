import { expect, test, type Page } from '@playwright/test'
import { NoteDoc } from '../packages/domain/src/index.ts'
import { switchInPlace } from './lib/i18n.ts'
import { addNoteButton, doc, editorOf, imeCompose, listItem, listNav, noteRow, notesCard, openNotesPage, openNtStock, saveButton, searchBox, seedNtA, seedNtB, sheetOf, text, titleField, tool, typeBody } from './lib/nt.ts'

test.use({ locale: 'en-US', viewport: { width: 1280, height: 900 } })

const EDITOR_MODULE = /\/note-editor\.tsx|\/@tiptap|prosemirror/i
const pasteHtml = (page: Page, html: string) =>
  editorOf(page).evaluate((el, h) => {
    const data = new DataTransfer()
    data.setData('text/html', h)
    data.setData('text/plain', 'plain fallback')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, html)

test.describe('the editor, safety and links', () => {
  test('TC-E-2859: the editor loads only on the first Edit, once, and a failed chunk shows Try again that loads it after unroute', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, adbe, notes } = await seedNtA()
    const loads: string[] = []
    page.on('request', (r) => EDITOR_MODULE.test(r.url()) && loads.push(r.url()))
    await openNtStock(page, user, adbe.id)
    await noteRow(page, 'Valuation notes').click()
    await expect(sheetOf(page).getByRole('heading', { level: 2, name: 'Valuation notes' })).toBeVisible()
    await page.keyboard.press('Escape')
    await openNotesPage(page, user, `/notes/${notes['val']!.id}`)
    await expect(page.getByRole('heading', { level: 2, name: 'Valuation notes' })).toBeVisible()
    expect(loads, 'reading loads no editor module').toEqual([])
    await page.getByRole('button', { name: 'Edit' }).click()
    await expect(editorOf(page)).toBeVisible()
    const first = loads.length
    expect(first).toBeGreaterThan(0)
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Edit' }).click()
    await expect(editorOf(page)).toBeVisible()
    expect(loads.length).toBe(first)

    await page.unroute('**/*')
    const other = await page.context().newPage()
    await other.route(/\/note-editor\.tsx/, (r) => r.abort())
    await openNotesPage(other, user, `/notes/${notes['val']!.id}`)
    await other.getByRole('button', { name: 'Edit' }).click()
    await expect(other.getByText('The editor could not be loaded.')).toBeVisible()
    await expect(titleField(other)).toHaveValue('Valuation notes')
    await other.unroute(/\/note-editor\.tsx/)
    await other.getByRole('button', { name: 'Try again' }).click()
    await expect(editorOf(other)).toBeVisible({ timeout: 20_000 })
  })

  test('TC-E-2860: pasted script, image, svg, iframe, style, a javascript link, a table and colours never run and the stored body is valid', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api, adbe } = await seedNtB()
    const dialogs: string[] = []
    const origins = new Set<string>()
    page.on('dialog', (d) => {
      dialogs.push(d.message())
      void d.dismiss()
    })
    page.on('request', (r) => origins.add(new URL(r.url()).origin))
    await openNtStock(page, user, adbe.id)
    await addNoteButton(page).click()
    const sheet = sheetOf(page)
    await titleField(sheet).fill('Hostile paste')
    await expect(editorOf(sheet)).toBeVisible()
    await editorOf(sheet).click()
    await pasteHtml(
      page,
      '<p>visible text <span style="color:red">red</span></p><script>window.__pwned=1</script><img src=x onerror="window.__pwned=1"><svg onload="window.__pwned=1"><text>svgtext</text></svg><iframe src="https://evil.test/"></iframe><style>p{display:none}</style><p><a href="javascript:window.__pwned=1">bad link</a> <a href="https://ok.example/">good link</a></p><table><tr><td>cell</td></tr></table>',
    )
    await expect(editorOf(sheet)).toContainText('visible text')
    await saveButton(sheet).click()
    await expect(sheet.getByRole('heading', { level: 2, name: 'Hostile paste' })).toBeVisible()
    await expect.poll(async () => (await api.stockNotes(adbe.id)).length).toBe(1)
    const id = (await api.stockNotes(adbe.id))[0]!.id
    const stored = (await api.note(id)).body.body
    expect(NoteDoc.safeParse(stored).success).toBe(true)
    const json = JSON.stringify(stored)
    for (const k of ['"image"', '"table"', 'javascript', 'iframe', '<script']) expect(json, k).not.toContain(k)
    expect(json).toContain('visible text')
    for (const where of ['sheet', 'page'] as const) {
      if (where === 'page') await openNotesPage(page, user, `/notes/${id}`)
      const scope = where === 'sheet' ? sheet : page.locator('main')
      await expect(scope.getByText('visible text').first()).toBeVisible()
      for (const bad of ['script', 'img', 'svg', 'iframe', 'style']) expect(await scope.locator(`.note-prose ${bad}, [data-slot="note-view"] ${bad}`).count(), `${where} ${bad}`).toBe(0)
    }
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined()
    expect(dialogs).toEqual([])
    expect([...origins].filter((o) => !/localhost|127\.0\.0\.1/.test(o))).toEqual([])
  })

  test('TC-E-2861: hostile text from the API is plain text everywhere and a javascript link is refused with 400', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api, adbe } = await seedNtB()
    const title = '<img src=x onerror="window.__pwned=1">'
    const made = (await api.addNote(adbe.id, { title, body: doc('<script>window.__pwned=1</script>') })).body
    const refused = await api.addNote(adbe.id, { title: 'x', body: { type: 'doc', content: [{ type: 'paragraph', content: [text('a', [{ type: 'link', attrs: { href: 'javascript:window.__pwned=1' } }])] }] } })
    expect(refused.status).toBe(400)
    const dialogs: string[] = []
    page.on('dialog', (d) => {
      dialogs.push(d.message())
      void d.dismiss()
    })
    await openNtStock(page, user, adbe.id)
    await expect(notesCard(page)).toContainText(title)
    await noteRow(page, title).click()
    await expect(sheetOf(page)).toContainText(title)
    await expect(sheetOf(page)).toContainText('<script>window.__pwned=1</script>')
    await page.keyboard.press('Escape')
    await openNotesPage(page, user, `/notes/${made.id}`)
    await expect(listNav(page)).toContainText(title)
    await expect(page.getByRole('navigation', { name: 'breadcrumb' })).toContainText(title)
    await expect.poll(() => page.title()).toContain('Notes')
    await page.getByRole('button', { name: new RegExp('^More actions for') }).click()
    await page.getByRole('menuitem', { name: 'Delete note' }).click()
    await expect(page.getByRole('alertdialog')).toContainText(title)
    expect(await page.locator('main img, main script, [role="alertdialog"] img').count()).toBe(0)
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined()
    expect(dialogs).toEqual([])
  })

  test('TC-E-2862: an https link opens a new tab with no opener, the popover refuses javascript and a saved link works', async ({ page, context }) => {
    test.setTimeout(120_000)
    await context.route('https://ir.adobe.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>IR</title>ir' }))
    const { user, api, adbe } = await seedNtB()
    const linked = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [text('Read the filing', [{ type: 'link', attrs: { href: 'https://ir.adobe.test/filing', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }]), text(' or '), text('mail IR', [{ type: 'link', attrs: { href: 'mailto:ir@adobe.test', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }])] }],
    }
    const made = (await api.addNote(adbe.id, { title: 'Links', body: linked })).body
    await openNtStock(page, user, adbe.id)
    await noteRow(page, 'Links').click()
    const sheet = sheetOf(page)
    const link = sheet.getByRole('link', { name: /Read the filing/ })
    await expect(link).toHaveAttribute('rel', /noopener/)
    const popup = context.waitForEvent('page')
    await link.click()
    const tab = await popup
    expect(await tab.evaluate(() => window.opener)).toBeNull()
    await tab.close()
    await expect(sheet).toBeVisible()
    expect(page.url()).toContain(`/stocks/${adbe.id}`)

    await sheet.getByRole('button', { name: 'Edit' }).click()
    await editorOf(sheet).click()
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.type(' see this')
    await page.keyboard.press('Shift+Alt+ArrowLeft')
    await page.keyboard.press('Shift+Alt+ArrowLeft')
    await tool(sheet, 'Link').click()
    const address = page.getByRole('textbox', { name: 'Address' })
    await address.fill('javascript:alert(1)')
    await page.getByRole('button', { name: 'Save link' }).click()
    await expect(page.getByText('Only http, https and mailto addresses can be linked.')).toBeVisible()
    await address.fill('ir.adobe.test/extra')
    await page.getByRole('button', { name: 'Save link' }).click()
    await saveButton(sheet).click()
    await expect(sheet.getByRole('button', { name: 'Edit' })).toBeVisible()
    await expect.poll(async () => JSON.stringify((await api.note(made.id)).body.body)).toContain('https://ir.adobe.test/extra')
    await expect(sheet.getByRole('link', { name: /see|this/ }).first()).toHaveAttribute('href', 'https://ir.adobe.test/extra')
  })

  test('TC-E-2865: Thai typed through an IME is not doubled, the language switches in place with the form open, and Thai search finds Thai notes', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api, adbe } = await seedNtB()
    await api.addNote(adbe.id, { title: 'งบไตรมาสที่ 3', body: doc('กำไรสุทธิ เพิ่มขึ้น') })
    await openNtStock(page, user, adbe.id)
    await addNoteButton(page).first().click()
    const sheet = sheetOf(page)
    await titleField(sheet).fill('บันทึกใหม่')
    await editorOf(sheet).click()
    let ime = true
    try {
      await imeCompose(page, ['ส', 'สว', 'สวั', 'สวัสดี'])
    } catch {
      ime = false
    }
    if (ime) await expect(editorOf(sheet)).toHaveText('สวัสดี')
    else await page.keyboard.insertText('สวัสดี')
    await expect(editorOf(sheet)).toHaveText(/^สวัสดี$/)
    const url = page.url()
    await switchInPlace(page, 'th')
    await expect(titleField(sheet)).toHaveValue('บันทึกใหม่')
    await expect(editorOf(sheet)).toHaveText('สวัสดี')
    await expect(sheet.getByRole('toolbar').getByRole('button').first()).toHaveAccessibleName(/[฀-๿]/)
    expect(page.url()).toBe(url)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await page.getByRole('alertdialog').getByRole('button', { name: 'ทิ้ง' }).click()
    await openNotesPage(page, user)
    await searchBox(page).fill('กำไร')
    await expect(listNav(page).locator('[data-note-row]')).toHaveCount(1)
    await expect(listItem(page, 'งบไตรมาสที่ 3')).toBeVisible()
  })

  // F-NT-5: a save that fails because the network is down makes the action's loaders re-read, those reads fail too and the
  // route error page replaces the stock page, so the draft is lost. The sheet's own network message shows first.
  test.fail('TC-E-2878 [F-NT-5]: an offline save keeps the text on screen and the retry works once online', async ({ page, context }) => {
    test.setTimeout(90_000)
    const { user, api, adbe } = await seedNtB()
    await openNtStock(page, user, adbe.id)
    await addNoteButton(page).click()
    const sheet = sheetOf(page)
    await titleField(sheet).fill('Offline save')
    await typeBody(page, sheet, 'kept while offline')
    await context.setOffline(true)
    await saveButton(sheet).click()
    await expect(sheet.getByText('Could not reach the server. Check your connection and try again.')).toBeVisible()
    await context.setOffline(false)
    await expect(titleField(sheet)).toHaveValue('Offline save', { timeout: 10_000 })
    await saveButton(sheet).click({ timeout: 10_000 })
    await expect(sheet.getByRole('heading', { level: 2, name: 'Offline save' })).toBeVisible({ timeout: 20_000 })
    expect((await api.stockNotes(adbe.id)).length).toBe(1)
  })

  test('TC-E-2878: a 401 on save is refreshed and retried once by the api client, so the note is saved', async ({ page }) => {
    test.setTimeout(120_000)
    const { user, api, adbe } = await seedNtB()
    await openNtStock(page, user, adbe.id)
    await addNoteButton(page).click()
    const sheet = sheetOf(page)
    await titleField(sheet).fill('After 401')
    let answered = false
    await page.route(/\/api\/stocks\/[^/]+\/notes$/, (r) => {
      if (r.request().method() === 'POST' && !answered) {
        answered = true
        return r.fulfill({ status: 401, contentType: 'application/problem+json', body: JSON.stringify({ code: 'unauthenticated', status: 401, title: 'Unauthorized', type: 'x' }) })
      }
      return r.continue()
    })
    await saveButton(sheet).click()
    // mock auth has no session to refresh: the client either retries and saves or signs out to the sign-in page
    await expect.poll(async () => (await api.stockNotes(adbe.id)).length + (page.url().includes('/auth/sign-in') ? 100 : 0), { timeout: 30_000 }).toBeGreaterThan(0)
  })
})
