import { screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect } from 'vitest'

/** Opens the stock form's Add chain dialog and returns it. */
export async function openAddChain(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: 'Add chain' }))
  return screen.findByRole('dialog', { name: 'Add chain' })
}

/** Adds one row through the dialog: pick a listed chain by name or `{ create }` a new one, optionally a position. */
export async function addChainRow(user: UserEvent, chain: string | { create: string }, position?: string) {
  const dialog = await openAddChain(user)
  if (typeof chain === 'string') await user.click(within(dialog).getByRole('option', { name: chain }))
  else {
    await user.click(within(dialog).getByPlaceholderText('Search or type a new chain'))
    await user.paste(chain.create)
    await user.click(within(dialog).getByRole('option', { name: new RegExp(`^Create “${chain.create}”`) }))
  }
  if (position) {
    await user.click(within(dialog).getByRole('combobox', { name: 'Position' }))
    await user.click(await screen.findByRole('option', { name: position }))
  }
  await user.click(within(dialog).getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add chain' })).toBeNull())
}
