import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'

/** The `⋯` button of an entry, named by its type and date (`Buy entry of 20 Nov 2026`). */
export const entryMenuButton = (entry: string) => screen.findByRole('button', { name: `Actions for ${entry}` })

/** Opens an entry's menu and picks Edit or Delete. */
export async function chooseEntryAction(user: UserEvent, action: 'Edit' | 'Delete', entry: string) {
  await user.click(await entryMenuButton(entry))
  await user.click(await screen.findByRole('menuitem', { name: action }))
}
