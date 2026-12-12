import { emptyNoteDoc } from '@investhesis/domain'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

const real = await vi.importActual<typeof import('./note-editor')>('./note-editor')
const load = vi.fn<() => Promise<typeof real>>()
vi.mock('./load-editor', () => ({ loadNoteEditor: () => load() }))

const { NoteEditorField } = await import('./note-editor-field')

describe('NoteEditorField', () => {
  it('TC-U-2817 a failed chunk shows an alert with Try again, and the second load renders the editor', async () => {
    load.mockRejectedValueOnce(new Error('chunk failed')).mockResolvedValue(real)
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <>
        <span id="lbl">Note</span>
        <NoteEditorField value={emptyNoteDoc} onChange={() => {}} labelledBy="lbl" />
      </>,
    )
    expect(screen.getByRole('status', { name: 'Loading the editor' })).toBeInTheDocument()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The editor could not be loaded.')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Note' })).toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
    spy.mockRestore()
  })
})
