import type { NoteDocType } from '@investhesis/domain'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NoteView } from './note-render'

const text = (t: string, marks?: unknown[]) => ({ type: 'text' as const, text: t, ...(marks ? { marks } : {}) })
const link = (href: string) => ({ type: 'link', attrs: { href } })

describe('NoteView', () => {
  it('TC-C-2850 renders every allowed element, with the headings one level below the sheet title', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [text('Highlights')] },
        { type: 'heading', attrs: { level: 3 }, content: [text('Detail')] },
        { type: 'paragraph', content: [text('bold', [{ type: 'bold' }]), text(' '), text('it', [{ type: 'italic' }]), text(' '), text('gone', [{ type: 'strike' }]), text(' '), text('x=1', [{ type: 'code' }])] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('one')] }] }] },
        { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('three')] }] }] },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [text('quoted')] }] },
        { type: 'codeBlock', content: [text('const a = 1')] },
        { type: 'horizontalRule' },
      ],
    } as unknown as NoteDocType
    const { container } = render(<NoteView doc={doc} />)
    expect(screen.getByRole('heading', { level: 3, name: 'Highlights' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 4, name: 'Detail' })).toBeInTheDocument()
    expect(container.querySelector('strong')).toHaveTextContent('bold')
    expect(container.querySelector('em')).toHaveTextContent('it')
    expect(container.querySelector('s')).toHaveTextContent('gone')
    expect(container.querySelector('p code')).toHaveTextContent('x=1')
    expect(container.querySelector('ul li')).toHaveTextContent('one')
    expect(container.querySelector('ol')).toHaveAttribute('start', '3')
    expect(container.querySelector('blockquote')).toHaveTextContent('quoted')
    expect(container.querySelector('pre > code')).toHaveTextContent('const a = 1')
    expect(container.querySelector('pre')).toHaveClass('overflow-x-auto')
    expect(container.querySelector('hr')).toBeInTheDocument()
  })

  it('TC-C-2851 stored hostile content is text, and a link that fails the rule is not a link', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [text('<script>window.__x=1</script>')] },
        ...['javascript:alert(1)', 'data:text/html,x', '/relative', '//evil.test'].map((href) => ({ type: 'paragraph', content: [text(`bad ${href}`, [link(href)])] })),
      ],
    } as unknown as NoteDocType
    const { container } = render(<NoteView doc={doc} />)
    expect(container.textContent).toContain('<script>window.__x=1</script>')
    expect(container.querySelector('script, img, iframe, style')).toBeNull()
    expect(container.querySelector('a')).toBeNull()
    expect(container.innerHTML).not.toContain('onerror')
    expect((window as unknown as { __x?: number }).__x).toBeUndefined()
  })

  it('TC-C-2852 good links keep their exact address, open in a new tab with no opener, and say so', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: ['https://ir.adobe.com', 'mailto:ir@adobe.com', 'HTTP://X.TEST'].flatMap((h, i) => [text(`link${i}`, [link(h)]), text(' ')]) }],
    } as unknown as NoteDocType
    render(<NoteView doc={doc} />)
    const links = screen.getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://ir.adobe.com', 'mailto:ir@adobe.com', 'HTTP://X.TEST'])
    for (const a of links) {
      expect(a).toHaveAttribute('target', '_blank')
      expect(a).toHaveAttribute('rel', 'noopener noreferrer nofollow')
      expect(a).toHaveTextContent('(opens in a new tab)')
    }
  })

  it('TC-C-2857 an empty body says so', () => {
    render(<NoteView doc={{ type: 'doc', content: [{ type: 'paragraph' }] }} />)
    expect(screen.getByText('No text in this note.')).toBeInTheDocument()
  })
})
