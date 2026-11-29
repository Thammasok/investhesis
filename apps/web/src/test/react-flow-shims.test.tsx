import { ReactFlow, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/base.css'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

afterEach(() => vi.restoreAllMocks())

describe('React Flow shims in jsdom', () => {
  it('TC-U-1100 React Flow draws two nodes and one edge with the shims', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const nodes: Node[] = [
      { id: 'a', position: { x: 0, y: 0 }, data: { label: 'A' } },
      { id: 'b', position: { x: 200, y: 0 }, data: { label: 'B' } },
    ]
    const edges: Edge[] = [{ id: 'a-b', source: 'a', target: 'b' }]
    const { container } = render(
      <div style={{ width: '800px', height: '600px' }}>
        <ReactFlow nodes={nodes} edges={edges} />
      </div>,
    )
    expect(container.querySelectorAll('.react-flow__node')).toHaveLength(2)
    await waitFor(() => expect(container.querySelectorAll('.react-flow__edge')).toHaveLength(1))
    expect(errors).not.toHaveBeenCalled()
  })

  it('TC-U-1101 Radix tooltip and dropdown still open with the new ResizeObserver', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    render(
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger>Hover me</TooltipTrigger>
          <TooltipContent>Tip text</TooltipContent>
        </Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>First item</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </TooltipProvider>,
    )
    await user.hover(screen.getByText('Hover me'))
    expect((await screen.findAllByText('Tip text')).length).toBeGreaterThan(0)
    await user.click(screen.getByText('Menu'))
    expect(await screen.findByRole('menuitem', { name: 'First item' })).toBeVisible()
    expect(errors.mock.calls.flat().join(' ')).not.toMatch(/ResizeObserver/)
  })
})
