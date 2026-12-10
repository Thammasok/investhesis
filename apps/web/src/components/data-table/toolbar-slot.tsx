import { createContext, useContext, useState, type ReactNode } from 'react'

type ToolbarSlot = { element: HTMLElement | null; setElement: (element: HTMLElement | null) => void }

const ToolbarSlotContext = createContext<ToolbarSlot | null>(null)

/**
 * Lets a table put its Columns menu on the toolbar row beside the search box: the toolbar registers
 * its slot element here and the table portals into it. Without a provider the menu stays by the table.
 */
export function ToolbarSlotProvider({ children }: { children: ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null)
  return <ToolbarSlotContext.Provider value={{ element, setElement }}>{children}</ToolbarSlotContext.Provider>
}

export function useToolbarSlot() {
  return useContext(ToolbarSlotContext)
}
