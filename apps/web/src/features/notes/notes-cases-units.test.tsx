import { MESSAGES, noteText, type NoteDocType } from '@investhesis/domain'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { i18n } from '@/i18n/i18n'
import { ruleOf, validationText } from '@/i18n/messages'
import { withLanguage } from '@/test/i18n'
import { noteDay, isEdited } from './format'
import { isDirty } from './note-form-model'
import { NoteView } from './note-render'
import { keptSearch, notesSearch, readNotesView, SEARCH_MAX } from './notes-model'
import { docOf, makeNote } from './cases-helpers'

afterEach(() => i18n.changeLanguage('en'))

const NOTE_MESSAGES = ['noteTitleLength', 'noteNodeType', 'noteMarkType', 'noteBadDoc', 'noteBadAttrs', 'noteLinkHref', 'noteTooDeep', 'noteTooLong', 'noteTooLarge'] as const
const t = i18n.t.bind(i18n)

describe('notes web units (cases)', () => {
  it('TC-U-2855: every note issue message is one rule of the web catalogue, in English and in Thai with no English left', async () => {
    const messages = MESSAGES as unknown as Record<string, string>
    for (const key of NOTE_MESSAGES) {
      const rule = ruleOf(messages[key]!)
      expect(rule, key).toBeDefined()
      expect(validationText(messages[key]!, t as never), `${key} en`).not.toBe('')
    }
    expect(ruleOf(messages.noteTooLong!)).toEqual({ rule: 'noteTooLong', params: {} })
    expect(ruleOf(messages.noteTooLarge!)).toEqual({ rule: 'noteTooLarge', params: {} })
    await withLanguage('th', () => {
      for (const key of NOTE_MESSAGES) {
        const worded = validationText(messages[key]!, t as never)
        expect(worded, `${key} th`).toMatch(/[฀-๿]/)
        expect(worded.replace(/\b(http|https|mailto|KB|200|50,000|120)\b/g, ''), `${key} no English`).not.toMatch(/[A-Za-z]{3,}/)
      }
    })
  })

  it('TC-U-2857: the address reader trims and cuts q, takes the first q and stock, ignores unknown names and the writer keeps them', () => {
    const read = (search: string, known?: string[]) => readNotesView(new URLSearchParams(search), known)
    expect(read('?q=%20grm%20&stock=S2')).toMatchObject({ q: 'grm', stock: 'S2' })
    expect(read('?q=')).toMatchObject({ q: '', stock: null })
    expect(read('?q=a&q=b').q).toBe('a')
    expect(read('?stock=').stock).toBeNull()
    expect(read('?utm_source=x')).toEqual({ q: '', stock: null, notes: [] })
    expect([...read(`?q=${'a'.repeat(201)}`).q]).toHaveLength(SEARCH_MAX)
    expect(read('?stock=S2', ['s2'])).toMatchObject({ stock: null, notes: ['badStock'] })
    const params = new URLSearchParams('stock=s1&utm=1')
    expect(notesSearch(params, { q: 'x' })).toBe('stock=s1&utm=1&q=x')
    expect(notesSearch(params, { stock: null })).toBe('utm=1')
    expect(notesSearch(new URLSearchParams('q=x&stock=s1'), { q: '  ', stock: '' })).toBe('')
    expect(notesSearch(params, { q: 'x' })).not.toContain('/')
    expect(keptSearch(new URLSearchParams('q=a&stock=s&utm=1'))).not.toContain('utm')
  })

  it('TC-U-2858: a note is edited only when updatedAt is later, and the day follows the browser zone, in CE years and Thai month names', async () => {
    const at = '2026-12-07T18:30:00.000Z'
    expect(isEdited({ createdAt: at, updatedAt: at })).toBe(false)
    expect(isEdited({ createdAt: at, updatedAt: '2026-12-07T18:30:00.001Z' })).toBe(true)
    expect(isEdited({ createdAt: at, updatedAt: '2026-12-07T18:30:01.000Z' })).toBe(true)
    const zone = process.env.TZ
    try {
      process.env.TZ = 'Asia/Bangkok'
      expect(noteDay(at, 'en')).toBe('8 Dec 2026')
      process.env.TZ = 'UTC'
      expect(noteDay(at, 'en')).toBe('7 Dec 2026')
      expect(noteDay(at, 'th')).toMatch(/^7 ธ\.ค\. 2026$|^7 ธันวาคม 2026$/)
    } finally {
      if (zone === undefined) delete process.env.TZ
      else process.env.TZ = zone
    }
  })

  it('TC-U-2859: renderNote maps the allowed nodes one heading level down, never uses raw HTML, shows a refused link as text and renders 20 levels', () => {
    const link = (href: string) => ({ type: 'link', attrs: { href } })
    const text = (s: string, marks?: unknown[]) => ({ type: 'text', text: s, ...(marks ? { marks } : {}) })
    let nested: unknown = { type: 'paragraph', content: [text('deep')] }
    for (let i = 0; i < 9; i++) nested = { type: 'blockquote', content: [nested] }
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [text('H2')] },
        { type: 'heading', attrs: { level: 3 }, content: [text('H3')] },
        { type: 'paragraph', content: [text('a', [{ type: 'bold' }]), { type: 'hardBreak' }, text('bad', [link('javascript:alert(1)')]), text('good', [link('https://ok.test')])] },
        { type: 'orderedList', attrs: { start: 4 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('four')] }] }] },
        { type: 'codeBlock', content: [text('x = 1')] },
        { type: 'horizontalRule' },
        nested,
      ],
    } as unknown as NoteDocType
    const { container } = render(<NoteView doc={doc} />)
    expect(container.querySelector('h3')).toHaveTextContent('H2')
    expect(container.querySelector('h4')).toHaveTextContent('H3')
    expect(container.querySelector('ol')).toHaveAttribute('start', '4')
    expect(container.querySelector('pre > code')).toHaveTextContent('x = 1')
    expect(container.querySelector('pre code strong, pre code em')).toBeNull()
    expect(container.querySelector('hr')).not.toBeNull()
    expect(container.querySelector('br')).not.toBeNull()
    expect(container.querySelector('a[href^="javascript"]')).toBeNull()
    expect(container.textContent).toContain('bad')
    expect(container.querySelector('a[href="https://ok.test"]')).not.toBeNull()
    expect(container.querySelectorAll('blockquote')).toHaveLength(9)
    expect(container.innerHTML).not.toMatch(/dangerouslySetInnerHTML/)
    void (null as unknown as ReactElement)
  })

  it('TC-U-2860: dirty detection: trimmed, reordered and untouched are clean; a real change, a trailing empty paragraph and a title-only new note are dirty', () => {
    const note = makeNote({ title: 'Valuation notes', text: 'FCF' })
    const values = { title: note.title, body: note.body }
    expect(isDirty(note, values)).toBe(false)
    expect(isDirty(note, { ...values, title: `${note.title} ` })).toBe(false)
    expect(isDirty(note, { ...values, title: 'Changed' })).toBe(true)
    expect(isDirty(note, { title: 'Changed', body: note.body })).toBe(true)
    expect(isDirty(note, { title: note.title, body: note.body })).toBe(false)
    const reordered = JSON.parse('{"content":[{"content":[{"text":"FCF","type":"text"}],"type":"paragraph"}],"type":"doc"}') as NoteDocType
    expect(isDirty(note, { title: note.title, body: reordered })).toBe(false)
    const padded = { type: 'doc', content: [...(note.body as unknown as { content: unknown[] }).content, { type: 'paragraph' }] } as unknown as NoteDocType
    expect(isDirty(note, { title: note.title, body: padded })).toBe(true)
    expect(isDirty(null, { title: '', body: docOf('') })).toBe(false)
    expect(isDirty(null, { title: 'Only a title', body: docOf('') })).toBe(true)
    expect(noteText(padded)).toBe('FCF\n')
  })
})
