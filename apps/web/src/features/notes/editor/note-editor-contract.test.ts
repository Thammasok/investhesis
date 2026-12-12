import { NOTE_MARKS, NOTE_NODES, NoteDoc } from '@investhesis/domain'
import { Editor, getSchema } from '@tiptap/react'
import { describe, expect, it } from 'vitest'
import { noteExtensions } from './note-extensions'

describe('NoteEditor schema contract with the domain', () => {
  it('TC-U-2812 node and mark names equal NOTE_NODES and NOTE_MARKS (no underline, headings 2 and 3 only)', () => {
    const schema = getSchema(noteExtensions(() => ''))
    expect(Object.keys(schema.nodes).sort()).toEqual([...NOTE_NODES].sort())
    expect(Object.keys(schema.marks).sort()).toEqual([...NOTE_MARKS].sort())
    const level = schema.nodes['heading']?.spec.attrs?.['level']
    expect(level?.default).toBe(1) // Tiptap's own default; the levels are enforced by parse rules and commands
    const html = '<h1>one</h1><h2>two</h2><h4>four</h4>'
    const editor = new Editor({ extensions: noteExtensions(() => ''), content: html })
    const kinds = (editor.getJSON().content ?? []).map((n) => `${n.type}${n.attrs?.['level'] ?? ''}`)
    // Levels outside 2 and 3 are not headings, so they fall back to paragraphs and keep their text.
    expect(kinds).toEqual(['paragraph', 'heading2', 'paragraph'])
    editor.destroy()
  })

  it('TC-U-2812 a doc using every button passes NoteDoc, with the attributes the installed Tiptap writes', () => {
    const editor = new Editor({ extensions: noteExtensions(() => '') })
    const c = () => editor.chain().focus()
    c().toggleHeading({ level: 2 }).insertContent('Heading two').run()
    c().insertContent({ type: 'paragraph' }).toggleHeading({ level: 3 }).insertContent('Heading three').run()
    c().insertContent({ type: 'paragraph' }).insertContent([
      { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
      { type: 'text', text: 'italic', marks: [{ type: 'italic' }] },
      { type: 'text', text: 'strike', marks: [{ type: 'strike' }] },
      { type: 'text', text: 'code', marks: [{ type: 'code' }] },
      { type: 'text', text: 'link', marks: [{ type: 'link', attrs: { href: 'https://ir.adobe.com' } }] },
      { type: 'hardBreak' },
    ]).run()
    editor.commands.insertContent({
      type: 'bulletList',
      content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] }],
    })
    editor.commands.insertContent({
      type: 'orderedList',
      content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] }],
    })
    editor.commands.insertContent({ type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'q' }] }] })
    editor.commands.insertContent({ type: 'codeBlock', content: [{ type: 'text', text: 'x = 1' }] })
    editor.commands.setHorizontalRule()
    const json = editor.getJSON()
    const used = new Set<string>()
    const walk = (n: { type?: string; marks?: { type: string }[]; content?: unknown[] }) => {
      if (n.type) used.add(n.type)
      for (const m of n.marks ?? []) used.add(m.type)
      for (const child of n.content ?? []) walk(child as never)
    }
    walk(json)
    for (const name of [...NOTE_NODES, ...NOTE_MARKS]) expect(used.has(name), name).toBe(true)
    const parsed = NoteDoc.safeParse(json)
    expect(parsed.error?.issues ?? []).toEqual([])
    expect(parsed.success).toBe(true)
    editor.destroy()
  })

  it('TC-U-2814 the link mark carries target and rel from the configuration, so a saved note opens safely', () => {
    const editor = new Editor({ extensions: noteExtensions(() => ''), content: '<p><a href="https://ir.adobe.com">x</a></p>' })
    expect(editor.getHTML()).toContain('rel="noopener noreferrer nofollow"')
    expect(editor.getHTML()).toContain('target="_blank"')
    editor.destroy()
  })
})
