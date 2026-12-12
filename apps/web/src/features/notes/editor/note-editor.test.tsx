import { NoteDoc, noteText } from '@investhesis/domain'
import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { pasteHtml, renderEditor } from './cases-helpers'

// A full-suite run is slow: give every async query the room a loaded machine needs.
configure({ asyncUtilTimeout: 20000 })

const names = (n: unknown): string[] => {
  const node = n as { type: string; marks?: { type: string }[]; content?: unknown[] }
  return [node.type, ...(node.marks ?? []).map((m) => `mark:${m.type}`), ...(node.content ?? []).flatMap(names)]
}

describe('NoteEditor', () => {
  it('TC-U-2813 toolbar buttons format the selection and show their pressed state', async () => {
    const h = renderEditor()
    const box = await h.textbox()
    await h.user.click(box)
    await h.user.keyboard('ARR')
    await h.user.keyboard('{Control>}a{/Control}')
    await h.user.click(screen.getByRole('button', { name: 'Bold' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true'))
    await h.user.click(screen.getByRole('button', { name: 'Heading 2' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Heading 2' })).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
    expect(h.last()).toEqual({
      type: 'doc',
      content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'ARR', marks: [{ type: 'bold' }] }] }],
    })
    expect(NoteDoc.safeParse(h.last()).success).toBe(true)
    // Bold again turns it off.
    await h.user.click(screen.getByRole('button', { name: 'Bold' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'false'))
  })

  it('TC-U-2813 every FR-002 button formats text and the result passes NoteDoc', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    const press = async (name: string) => {
      await h.user.click(screen.getByRole('button', { name }))
    }
    for (const [name, node] of [
      ['Heading 3', 'heading'],
      ['Bulleted list', 'bulletList'],
      ['Numbered list', 'orderedList'],
      ['Quote', 'blockquote'],
      ['Code block', 'codeBlock'],
    ] as const) {
      await h.user.keyboard('x')
      await press(name)
      expect(names(h.last())).toContain(node)
      await press(name) // toggled off again
      await h.user.keyboard('{Enter}')
    }
    for (const [name, mark] of [
      ['Italic', 'mark:italic'],
      ['Strikethrough', 'mark:strike'],
      ['Inline code', 'mark:code'],
    ] as const) {
      await h.user.keyboard('{Control>}a{/Control}')
      await press(name)
      expect(names(h.last())).toContain(mark)
    }
    await press('Horizontal rule')
    expect(names(h.last())).toContain('horizontalRule')
    expect(NoteDoc.safeParse(h.last()).success).toBe(true)
  })

  it('TC-U-2813 undo and redo are disabled at the ends of the history', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled()
    await h.user.keyboard('abc')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled())
    await h.user.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Redo' })).toBeEnabled())
    expect(noteText(h.last())).toBe('')
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
    // The button that disabled itself did not drop focus on the page.
    expect(document.activeElement).not.toBe(document.body)
  })

  it('TC-U-2814 pasted HTML keeps only the allowed formatting and its text', async () => {
    const h = renderEditor()
    const box = await h.textbox()
    await h.user.click(box)
    act(() =>
      pasteHtml(
        box,
        '<p>Hi <span style="color:red">red</span></p><img src="x"><table><tr><td>cell</td></tr></table><script>x()</script><u>u</u>',
      ),
    )
    await waitFor(() => expect(h.docs.length).toBeGreaterThan(0))
    const doc = h.last()
    expect(NoteDoc.safeParse(doc).success).toBe(true)
    const all = names(doc)
    expect(all).not.toContain('image')
    expect(all).not.toContain('table')
    expect(all.filter((n) => n.startsWith('mark:'))).toEqual([])
    const text = noteText(doc)
    expect(text).toContain('Hi red')
    expect(text).toContain('cell')
    expect(text).toContain('u')
    expect(text).not.toContain('x()')
  })

  it('TC-U-2814 a pasted link with a refused scheme keeps its text without a link', async () => {
    const h = renderEditor()
    const box = await h.textbox()
    await h.user.click(box)
    act(() => pasteHtml(box, '<p><a href="javascript:alert(1)">bad</a> <a href="https://ok.example/">good</a></p>'))
    await waitFor(() => expect(h.docs.length).toBeGreaterThan(0))
    const links = JSON.stringify(h.last()).match(/"href":"[^"]*"/g)
    expect(links).toEqual(['"href":"https://ok.example/"'])
    expect(noteText(h.last())).toContain('bad')
  })

  it('TC-U-2815 the link popover refuses a bad scheme, then saves a bare address as https', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    await h.user.keyboard('Adobe IR')
    await h.user.keyboard('{Control>}a{/Control}')
    await h.user.click(screen.getByRole('button', { name: 'Link' }))
    const input = await screen.findByLabelText('Address')
    await h.user.type(input, 'javascript:alert(1)')
    await h.user.click(screen.getByRole('button', { name: 'Save link' }))
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Only http, https and mailto addresses can be linked.')).toBeInTheDocument()
    expect(JSON.stringify(h.docs)).not.toContain('"link"')

    await h.user.clear(input)
    await h.user.type(input, 'ir.adobe.com')
    await h.user.click(screen.getByRole('button', { name: 'Save link' }))
    await waitFor(() => expect(JSON.stringify(h.last())).toContain('"href":"https://ir.adobe.com"'))
    expect(NoteDoc.safeParse(h.last()).success).toBe(true)
    await waitFor(() => expect(screen.queryByLabelText('Address')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Note' })).toHaveFocus())
  })

  it('TC-U-2815 an existing link opens with its address and can be removed; Esc returns to the text', async () => {
    const h = renderEditor({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'site', marks: [{ type: 'link', attrs: { href: 'https://a.example/', target: '_blank', rel: 'noopener noreferrer nofollow', class: null } }] }] }],
    })
    const box = await h.textbox()
    await h.user.click(within(box).getByText('site'))
    await h.user.keyboard('{Control>}k{/Control}')
    const input = await screen.findByLabelText('Address')
    expect(input).toHaveValue('https://a.example/')
    await h.user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByLabelText('Address')).not.toBeInTheDocument())
    await waitFor(() => expect(box).toHaveFocus())
    await h.user.keyboard('{Control>}k{/Control}')
    await h.user.click(await screen.findByRole('button', { name: 'Remove link' }))
    await waitFor(() => expect(JSON.stringify(h.last())).not.toContain('"link"'))
    expect(noteText(h.last())).toBe('site')
  })

  it('TC-U-2815 the link popover does not submit the form around the editor', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    await h.user.keyboard('x{Control>}a{/Control}')
    await h.user.click(screen.getByRole('button', { name: 'Link' }))
    const input = await screen.findByLabelText('Address')
    let submitted = false
    document.querySelector('form')?.addEventListener('submit', () => (submitted = true))
    await h.user.type(input, 'example.com{Enter}')
    expect(submitted).toBe(false)
  })

  it('TC-U-2815 autolink ignores a refused scheme and links a plain address', async () => {
    const h = renderEditor()
    await h.user.click(await h.textbox())
    // one key at a time, each waited for: under load ProseMirror's DOM observer drops characters typed in a burst
    const slow = async (text: string) => {
      for (const ch of text) {
        const len = () => (h.docs.length ? JSON.stringify(h.last()).length : 0)
        const before = len()
        await h.user.keyboard(ch)
        await waitFor(() => expect(len()).toBeGreaterThan(before))
      }
    }
    await slow('see javascript:alert(1) now ')
    expect(JSON.stringify(h.last())).not.toContain('"link"')
    await slow('and https://example.com/x ')
    // The autolink runs when the space is typed; under the full suite's load that can take longer than waitFor's 1 s.
    await waitFor(() => expect(JSON.stringify(h.last())).toContain('"href":"https://example.com/x"'), { timeout: 15000 })
  }, 40_000)

  it('TC-U-2816 the toolbar is one tab stop with roving arrow keys, and Tab is never trapped', async () => {
    const h = renderEditor()
    await h.textbox()
    await h.user.click(screen.getByLabelText('Title'))
    await h.user.tab()
    const bar = screen.getByRole('toolbar', { name: 'Formatting' })
    const buttons = within(bar).getAllByRole('button')
    expect(buttons[0]).toHaveFocus()
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1)
    await h.user.keyboard('{ArrowRight}{ArrowRight}')
    expect(buttons[2]).toHaveFocus()
    expect(buttons[2]).toHaveAccessibleName('Bold')
    await h.user.keyboard('{End}')
    const enabled = buttons.filter((b) => !(b as HTMLButtonElement).disabled)
    expect(enabled[enabled.length - 1]).toHaveFocus()
    await h.user.keyboard('{Home}')
    expect(buttons[0]).toHaveFocus()
    await h.user.keyboard('{ArrowLeft}')
    expect(enabled[enabled.length - 1]).toHaveFocus()
    await h.user.tab()
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveFocus()
    await h.user.tab()
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
  })

  it('exposes the textbox, toolbar and invalid state to assistive technology', async () => {
    const h = renderEditor()
    const box = await h.textbox()
    expect(box).toHaveAttribute('aria-multiline', 'true')
    expect(box).toHaveAttribute('aria-labelledby', 'lbl')
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toHaveAttribute('aria-controls', box.id)
    expect(box).toHaveClass('note-prose')
  })
})
