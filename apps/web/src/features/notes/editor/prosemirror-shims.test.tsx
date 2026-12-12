import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { describe, expect, it, vi } from 'vitest'

// The jsdom shims ProseMirror needs (stock-notes v1.0 T-004). The editor test files would fail with unhandled
// `getClientRects` / `elementFromPoint` errors without them.
function Bare() {
  const editor = useEditor({ immediatelyRender: false, extensions: [StarterKit], content: '<p>hello</p>' })
  return <EditorContent editor={editor} />
}

describe('jsdom shims for ProseMirror', () => {
  it('TC-U-2812 a Range answers rects and the document answers elementFromPoint', () => {
    const range = document.createRange()
    expect(range.getClientRects()).toHaveLength(0)
    expect(range.getBoundingClientRect().width).toBe(0)
    expect(document.elementFromPoint(1, 1)).toBeNull()
  })

  it('TC-U-2812 typing, selecting and a paste run without an unhandled error', async () => {
    const errors = vi.fn()
    window.addEventListener('error', errors)
    render(<Bare />)
    const box = await waitFor(() => screen.getByRole('textbox'))
    await userEvent.setup().click(box)
    await userEvent.setup().keyboard('{Control>}a{/Control}x')
    act(() => {
      box.dispatchEvent(new Event('paste', { bubbles: true, cancelable: true }))
    })
    await waitFor(() => expect(box).toHaveTextContent('x'))
    expect(errors).not.toHaveBeenCalled()
    window.removeEventListener('error', errors)
  })
})
