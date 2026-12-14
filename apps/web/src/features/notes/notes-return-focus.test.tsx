import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { makeNote, stock, summaryOf } from './cases-helpers'
import { NotesSection } from './components/notes-section'

const notes = [makeNote({ id: 'n1', title: 'Valuation notes' }), makeNote({ id: 'n2', title: 'Q3 earnings call' })].map(summaryOf)
const rowOf = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title}`) })

const mount = (returnRow: string | null) =>
  render(
    <MemoryRouter>
      <button type="button">elsewhere</button>
      <NotesSection entries={notes} stock={stock} onOpen={() => {}} returnRow={returnRow} />
    </MemoryRouter>,
  )

describe('focus after the sheet closes and a late re-read remounts the section', () => {
  it('TC-E-2872 (unit): the remounted section gives focus back to the row the sheet returned to', () => {
    // Arrange: the sheet closed onto n1, then the re-read replaced the section and focus fell to the page.
    ;(document.activeElement as HTMLElement | null)?.blur()

    // Act
    mount('n1')

    // Assert
    expect(rowOf('Valuation notes')).toHaveFocus()
  })

  it('TC-E-2872 (unit): it takes nothing from an element that already holds focus, and does nothing without a row', () => {
    // Arrange
    const { unmount } = mount(null)
    screen.getByRole('button', { name: 'elsewhere' }).focus()
    unmount()
    const other = document.createElement('button')
    document.body.append(other)
    other.focus()

    // Act
    mount('n1')

    // Assert
    expect(other).toHaveFocus()
    other.remove()
  })
})
