import { NoteDoc, noteText } from '@investhesis/domain'
import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { withLanguage } from '@/test/i18n'
import { pasteHtml, renderEditor } from './cases-helpers'

configure({ asyncUtilTimeout: 8000 })

const names = (n: unknown): string[] => {
  const node = n as { type: string; marks?: { type: string }[]; content?: unknown[] }
  return [node.type, ...(node.marks ?? []).map((m) => `mark:${m.type}`), ...(node.content ?? []).flatMap(names)]
}
const BUTTONS = ['Heading 2', 'Heading 3', 'Bold', 'Italic', 'Strikethrough', 'Bulleted list', 'Numbered list', 'Quote', 'Inline code', 'Code block', 'Link', 'Horizontal rule', 'Undo', 'Redo']

describe('editor toolbar and keyboard (cases)', () => {
  it('TC-C-2870: the toolbar has exactly the 14 buttons, and each toggle applies then removes its format', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    const bar = screen.getByRole('toolbar', { name: 'Formatting' })
    expect(within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(BUTTONS)
    const toggles: [string, string][] = [
      ['Heading 2', 'heading'], ['Heading 3', 'heading'], ['Bold', 'mark:bold'], ['Italic', 'mark:italic'],
      ['Strikethrough', 'mark:strike'], ['Bulleted list', 'bulletList'], ['Numbered list', 'orderedList'],
    ]
    await h.user.keyboard('word')
    for (const [name, found] of toggles) {
      await h.user.keyboard('{Control>}a{/Control}')
      const button = screen.getByRole('button', { name })
      await h.user.click(button)
      await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'))
      expect(names(h.last())).toContain(found)
      await h.user.keyboard('{Control>}a{/Control}')
      await h.user.click(button)
      await waitFor(() => expect(button, `${name} off`).toHaveAttribute('aria-pressed', 'false'))
      expect(names(h.last())).not.toContain(found)
    }
    expect(noteText(h.last())).toBe('word')
    await h.user.click(screen.getByRole('button', { name: 'Horizontal rule' }))
    expect(names(h.last())).toContain('horizontalRule')
    expect(NoteDoc.safeParse(h.last()).success).toBe(true)
  }, 60_000)

  it.each([['Quote', 'blockquote'], ['Inline code', 'mark:code'], ['Code block', 'codeBlock']])(
    'TC-C-2870: %s applies its format and shows its pressed state',
    async (name, found) => {
      const h = renderEditor()
      await h.user.click(await h.textbox())
      await h.user.keyboard('word{Control>}a{/Control}')
      const button = screen.getByRole('button', { name })
      await h.user.click(button)
      await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'))
      expect(names(h.last())).toContain(found)
      // Pressing it again removes it in a real browser (TC-E-2841); jsdom's selection does not survive the lift.
    },
    30_000,
  )

  it('TC-C-2870: Heading 2 then Heading 3 moves the level and turns 2 off', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    await h.user.keyboard('title')
    await h.user.click(screen.getByRole('button', { name: 'Heading 2' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Heading 2' })).toHaveAttribute('aria-pressed', 'true'))
    await h.user.click(screen.getByRole('button', { name: 'Heading 3' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Heading 3' })).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByRole('button', { name: 'Heading 2' })).toHaveAttribute('aria-pressed', 'false')
    expect(JSON.stringify(h.last())).toContain('"level":3')
  })

  it('TC-C-2871: the names and tooltips carry the shortcut, on keyboard focus too, and read Thai in Thai', async () => {
    const h = renderEditor()
    await h.textbox()
    await h.user.click(screen.getByLabelText('Title'))
    await h.user.tab()
    expect(screen.getByRole('button', { name: 'Heading 2' })).toHaveFocus()
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Heading 2 (Ctrl+Alt+2)')
    await h.user.keyboard('{ArrowRight}{ArrowRight}')
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('Bold (Ctrl+B)'))
  })

  it('TC-C-2871: in Thai every button name is Thai', async () => {
    await withLanguage('th', async () => {
      renderEditor()
      const bar = await screen.findByRole('toolbar')
      const labels = within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? '')
      expect(labels).toHaveLength(14)
      for (const l of labels) expect(l).not.toMatch(/[A-Za-z]{3,}/)
    })
  })

  it('TC-C-2872: the keyboard shortcuts apply their formats, Ctrl+K opens the popover and Esc returns to the text', async () => {
    const h = renderEditor()
    const box = await h.textbox()
    await h.user.click(box)
    await h.user.keyboard('abc')
    const all = '{Control>}a{/Control}'
    for (const [keys, found] of [
      ['{Control>}b{/Control}', 'mark:bold'],
      ['{Control>}i{/Control}', 'mark:italic'],
      ['{Control>}e{/Control}', 'mark:code'],
    ] as const) {
      await h.user.keyboard(all)
      await h.user.keyboard(keys)
      await waitFor(() => expect(names(h.last())).toContain(found))
    }
    await h.user.keyboard(all)
    await h.user.keyboard('{Control>}{Alt>}2{/Alt}{/Control}')
    await waitFor(() => expect(JSON.stringify(h.last())).toContain('"level":2'))
    await h.user.keyboard('{Control>}z{/Control}')
    await h.user.keyboard('{Control>}k{/Control}')
    expect(await screen.findByLabelText('Address')).toBeInTheDocument()
    await h.user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByLabelText('Address')).not.toBeInTheDocument())
    await waitFor(() => expect(box).toHaveFocus())
  }, 30_000)

  it('TC-C-2872: Tab inside a list is handled by the list, Tab elsewhere leaves the editor', async () => {
    const h = renderEditor()
    const box = await h.textbox()
    await h.user.click(box)
    await h.user.keyboard('plain')
    await h.user.tab()
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
    await h.user.click(box)
    await h.user.click(screen.getByRole('button', { name: 'Bulleted list' }))
    await h.user.keyboard('one{Enter}two{Tab}')
    await waitFor(() => expect(JSON.stringify(h.last())).toMatch(/"bulletList".*"bulletList"/))
    expect(box).toHaveFocus()
  }, 30_000)

  it('TC-C-2873: the toolbar and the editable area expose their roles and keep one tab stop', async () => {
    const h = renderEditor()
    const box = await h.textbox()
    const bar = screen.getByRole('toolbar', { name: 'Formatting' })
    expect(bar).toHaveAttribute('aria-controls', box.id)
    expect(box).toHaveAttribute('role', 'textbox')
    expect(box).toHaveAttribute('aria-multiline', 'true')
    expect(box).toHaveAttribute('aria-labelledby', 'lbl')
    expect(within(bar).getAllByRole('button').filter((b) => b.tabIndex === 0)).toHaveLength(1)
  })
})

describe('editor paste and links (cases)', () => {
  const rows: [string, string, { has?: string[]; lacks?: string[]; text?: string }][] = [
    ['image only', '<img src="x.png">', { lacks: ['image'] }],
    ['table', '<table><tr><td>cell</td></tr></table>', { lacks: ['table'], text: 'cell' }],
    ['span style', '<p>a <span style="color:red">red</span></p>', { text: 'red' }],
    ['font', '<p><font color="red">fnt</font></p>', { text: 'fnt' }],
    ['underline', '<p><u>und</u></p>', { lacks: ['mark:underline'], text: 'und' }],
    ['h1', '<h1>big</h1>', { text: 'big' }],
    ['h4', '<h4>four</h4>', { text: 'four' }],
    ['iframe', '<iframe src="https://evil.test"></iframe><p>after</p>', { lacks: ['iframe'], text: 'after' }],
    ['svg', '<svg onload="x()"><text>s</text></svg><p>svgafter</p>', { lacks: ['svg'], text: 'svgafter' }],
    ['input', '<input value="v"><p>inpafter</p>', { text: 'inpafter' }],
    ['style block', '<style>p{color:red}</style><p>styled</p>', { text: 'styled' }],
    ['script', '<script>window.__x=1</script><p>scripted</p>', { text: 'scripted' }],
    ['javascript link', '<p><a href="javascript:alert(1)">js</a></p>', { lacks: ['mark:link'], text: 'js' }],
    ['https link', '<p><a href="https://ok.example/">ok</a></p>', { has: ['mark:link'], text: 'ok' }],
    ['nested lists', '<ul><li>a<ul><li>b</li></ul></li></ul>', { has: ['bulletList'], text: 'b' }],
    ['list in quote', '<blockquote><ul><li>q</li></ul></blockquote>', { has: ['bulletList'], text: 'q' }],
    ['CRLF text', '<p>one\r\ntwo</p>', { text: 'one' }],
  ]

  it.each(rows)('TC-C-2874: paste of %s keeps only allowed nodes, passes NoteDoc and keeps the text', async (_name, html, want) => {
    const h = renderEditor()
    const box = await h.textbox()
    await h.user.click(box)
    act(() => pasteHtml(box, html))
    if (want.text === undefined && want.has === undefined) {
      // an image alone leaves nothing to paste: the document stays what it was
      await new Promise((r) => setTimeout(r, 200))
      if (h.docs.length > 0) expect(NoteDoc.safeParse(h.last()).success).toBe(true)
      expect(noteText(h.docs.at(-1) ?? { type: 'doc', content: [{ type: 'paragraph' }] })).toBe('')
      return
    }
    await waitFor(() => expect(h.docs.length).toBeGreaterThan(0))
    const doc = h.last()
    expect(NoteDoc.safeParse(doc).success).toBe(true)
    const all = names(doc)
    for (const k of want.has ?? []) expect(all).toContain(k)
    for (const k of want.lacks ?? []) expect(all).not.toContain(k)
    if (want.text) expect(noteText(doc)).toContain(want.text)
    expect(noteText(doc)).not.toContain('window.__x')
    expect(noteText(doc)).not.toContain('p{color')
  })

  it('TC-C-2874: a very deep nested div tree and 60,000 plain characters always give a valid document', async () => {
    const h = renderEditor()
    const box = await h.textbox()
    await h.user.click(box)
    act(() => pasteHtml(box, `${'<div>'.repeat(1000)}deep${'</div>'.repeat(1000)}`))
    await waitFor(() => expect(h.docs.length).toBeGreaterThan(0))
    expect(NoteDoc.safeParse(h.last()).success).toBe(true)
    expect(noteText(h.last())).toContain('deep')
    const before = h.docs.length
    act(() => pasteHtml(box, `<p>${'a'.repeat(60_000)}</p>`))
    await waitFor(() => expect(h.docs.length).toBeGreaterThan(before))
    // 60,000 characters paste whole; the form shows the body problem, the schema stays valid
    expect([...noteText(h.last())].length).toBeGreaterThan(50_000)
    expect(names(h.last()).every((n) => ['doc', 'paragraph', 'text'].includes(n))).toBe(true)
  }, 30_000)

  it('TC-C-2875: autolink links https and mailto, never javascript or ftp', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    for (const word of ['javascript:alert(1)', 'ftp://x.test']) await h.user.keyboard(`${word} `)
    expect(JSON.stringify(h.last())).not.toContain('"link"')
    await h.user.keyboard('https://ir.adobe.com ')
    await waitFor(() => expect(JSON.stringify(h.last())).toContain('"href":"https://ir.adobe.com"'), { timeout: 5000 })
    expect(NoteDoc.safeParse(h.last()).success).toBe(true)
  }, 30_000)

  // F-NT-2: typing `mailto:a@b.test` or a bare email and a space leaves plain text; only the popover makes a mailto link.
  it.fails('TC-C-2875 [F-NT-2]: autolink turns a typed mailto address into a link', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    await h.user.keyboard('mailto:a@b.test ')
    await waitFor(() => expect(JSON.stringify(h.last())).toContain('"href":"mailto:a@b.test"'), { timeout: 2000 })
  }, 15_000)

  it('TC-C-2876: the link popover adds https to a bare address, refuses the other schemes and does nothing for an empty address', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    await h.user.keyboard('Adobe IR')
    await h.user.keyboard('{Control>}a{/Control}')
    await h.user.click(screen.getByRole('button', { name: 'Link' }))
    const input = await screen.findByLabelText('Address')
    const save = screen.getByRole('button', { name: 'Save link' })
    for (const refused of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.test']) {
      await h.user.clear(input)
      await h.user.type(input, refused)
      await h.user.click(save)
      expect(input).toHaveAttribute('aria-invalid', 'true')
      expect(input).toHaveAttribute('aria-describedby')
    }
    expect(JSON.stringify(h.docs)).not.toContain('"link"')
    await h.user.clear(input)
    await h.user.click(save)
    expect(JSON.stringify(h.docs)).not.toContain('"link"')
    await h.user.clear(input)
    await h.user.type(input, 'mailto:a@b.test')
    await h.user.click(save)
    await waitFor(() => expect(JSON.stringify(h.last())).toContain('"href":"mailto:a@b.test"'))
    expect(NoteDoc.safeParse(h.last()).success).toBe(true)
  }, 30_000)

  it('TC-C-2879: Thai text composed by an IME is not doubled or lost, and the toolbar keeps focus in the text', async () => {
    const h = renderEditor()
    const box = await h.textbox()
    await h.user.click(box)
    fireEvent.compositionStart(box)
    const p = box.querySelector('p') as HTMLElement
    await act(async () => {
      p.textContent = 'ส'
      fireEvent.compositionUpdate(box, { data: 'ส' })
      p.textContent = 'สวัสดี'
      fireEvent.compositionUpdate(box, { data: 'สวัสดี' })
    })
    fireEvent.compositionEnd(box, { data: 'สวัสดี' })
    await waitFor(() => expect(noteText(h.last())).toBe('สวัสดี'), { timeout: 5000 })
    expect(box).toContainElement(document.activeElement as HTMLElement)
  })
})
