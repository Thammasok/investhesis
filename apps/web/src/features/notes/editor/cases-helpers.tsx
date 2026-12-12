import { emptyNoteDoc, type NoteDocType } from '@investhesis/domain'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect } from 'vitest'
import NoteEditor from './note-editor'

export type Harness = { docs: NoteDocType[]; last: () => NoteDocType; user: ReturnType<typeof userEvent.setup> }

/** The editor on its own, in a controlled wrapper like the note form's, with a title field before and a button after it. */
export function renderEditor(initial: NoteDocType = emptyNoteDoc): Harness & { textbox: () => Promise<HTMLElement> } {
  const docs: NoteDocType[] = []
  function Wrapper() {
    const [value, setValue] = useState(initial)
    return (
      <form>
        <input aria-label="Title" />
        <span id="lbl">Note</span>
        <NoteEditor
          value={value}
          labelledBy="lbl"
          onChange={(d) => {
            docs.push(d)
            setValue(d)
          }}
        />
        <button type="button">After</button>
      </form>
    )
  }
  // ProseMirror reads typed text back from the DOM after a mutation callback; user-event's zero-delay typing outruns it
  // in jsdom when React re-renders between keys and characters get lost, so keys are ten milliseconds apart.
  const user = userEvent.setup({ delay: 10 })
  render(<Wrapper />)
  return {
    docs,
    last: () => docs[docs.length - 1] as NoteDocType,
    user,
    textbox: async () => {
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'Note' })).toBeInTheDocument())
      return screen.getByRole('textbox', { name: 'Note' })
    },
  }
}

/** Fires a paste of HTML into the editable element (jsdom has no clipboard; ProseMirror reads `clipboardData`). */
export function pasteHtml(el: HTMLElement, html: string, plain = '') {
  const data = { getData: (t: string) => (t === 'text/html' ? html : t === 'text/plain' ? plain : ''), types: ['text/html', 'text/plain'], files: [], items: [] }
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: data })
  el.dispatchEvent(event)
}
