import { describe, expect, it } from 'vitest'
import {
  NoteDoc,
  NoteInput,
  NotePatch,
  NotePin,
  NOTE_LIMITS,
  NOTE_MARKS,
  NOTE_NODES,
  emptyNoteDoc,
  isAllowedHref,
  noteExcerpt,
  noteText,
} from './notes.ts'

type Any = Record<string, unknown>
const t = (text: string, marks?: Any[]) => (marks ? { type: 'text', text, marks } : { type: 'text', text })
const p = (...content: Any[]) => ({ type: 'paragraph', content })
const doc = (...content: Any[]) => ({ type: 'doc', content })
const paths = (r: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  r.error?.issues.map((i) => i.path.join('.'))
const nested = (depth: number) => {
  let n: Any = p(t('x'))
  for (let i = 0; i < depth; i++) n = { type: 'blockquote', content: [n] }
  return doc(n)
}

const allNodesDoc = doc(
  { type: 'heading', attrs: { level: 2 }, content: [t('H2')] },
  { type: 'heading', attrs: { level: 3 }, content: [t('H3')] },
  p(
    t('b', [{ type: 'bold' }]),
    t('i', [{ type: 'italic' }]),
    t('s', [{ type: 'strike' }]),
    t('c', [{ type: 'code' }]),
    t('l', [{ type: 'link', attrs: { href: 'https://ir.adobe.com', target: '_blank', rel: 'noopener', class: null, title: null } }]),
    { type: 'hardBreak' },
  ),
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('a'))] }] },
  { type: 'orderedList', attrs: { start: 1, type: null }, content: [{ type: 'listItem', content: [p(t('b'))] }] },
  { type: 'blockquote', content: [p(t('q'))] },
  { type: 'codeBlock', attrs: { language: null }, content: [t('x = 1')] },
  { type: 'horizontalRule' },
)

describe('NoteDoc', () => {
  it('TC-U-2800: a document with every allowed node and mark parses', () => {
    const r = NoteDoc.safeParse(allNodesDoc)
    expect(r.success && r.data).toEqual(allNodesDoc)
    expect(NOTE_NODES).toContain('codeBlock')
    expect(NOTE_MARKS).toEqual(['bold', 'italic', 'strike', 'code', 'link'])
  })

  it('TC-U-2801: an unknown node, mark or attribute is refused with its path', () => {
    expect(paths(NoteDoc.safeParse(doc({ type: 'image' })))).toEqual(['content.0.type'])
    expect(paths(NoteDoc.safeParse(doc(p(t('a', [{ type: 'underline' }])))))).toEqual([
      'content.0.content.0.marks.0.type',
    ])
    expect(paths(NoteDoc.safeParse(doc({ type: 'heading', attrs: { level: 1 }, content: [t('a')] })))).toEqual([
      'content.0.attrs.level',
    ])
  })

  it('TC-U-2802: extra keys are refused (strict)', () => {
    expect(paths(NoteDoc.safeParse(doc({ type: 'paragraph', style: 'color:red' })))).toEqual(['content.0.style'])
    expect(paths(NoteDoc.safeParse({ type: 'doc', content: [p(t('a'))], extra: 1 }))).toEqual(['extra'])
    expect(paths(NoteDoc.safeParse(doc(p({ type: 'text', text: 'a', x: 1 }))))).toEqual(['content.0.content.0.x'])
  })

  it('TC-U-2803: link schemes', () => {
    const inputs = [
      'https://ir.adobe.com',
      'HTTP://x.test',
      'mailto:ir@adobe.com',
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,x',
      '/notes',
      '//evil.test',
      'ftp://x.test',
      ' https://x.test',
    ]
    expect(inputs.map(isAllowedHref)).toEqual([true, true, true, false, false, false, false, false, false, false])
  })

  it('TC-U-2804: a link mark with a refused href fails the document', () => {
    const bad = doc(p(t('a', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }])))
    expect(paths(NoteDoc.safeParse(bad))).toEqual(['content.0.content.0.marks.0.attrs.href'])
  })

  it('TC-U-2805: nesting deeper than 20 is refused', () => {
    expect(NoteDoc.safeParse(nested(20)).success).toBe(true)
    const r = NoteDoc.safeParse(nested(21))
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toMatch(/too deeply nested/)
  })

  it('TC-U-2806: plain text of a document', () => {
    const d = doc(
      { type: 'heading', attrs: { level: 2 }, content: [t('Highlights')] },
      { type: 'bulletList', content: [p(t('ARR +11%')), p(t('Firefly'))].map((c) => ({ type: 'listItem', content: [c] })) },
      p(t('a'), { type: 'hardBreak' }, t('b')),
      { type: 'horizontalRule' },
      { type: 'codeBlock', content: [t('x = 1')] },
    )
    expect(noteText(NoteDoc.parse(d))).toBe('Highlights\nARR +11%\nFirefly\na\nb\n\nx = 1')
    expect(noteText(emptyNoteDoc)).toBe('')
  })

  it('TC-U-2807: excerpt folds white space and cuts at 160 code points', () => {
    expect(noteExcerpt('  Line one\n\nLine   two  ')).toBe('Line one Line two')
    const thai = 'ก'.repeat(100) + '😀'.repeat(100)
    const ex = noteExcerpt(thai)
    expect([...ex]).toHaveLength(160)
    expect(ex.endsWith('😀')).toBe(true)
  })
})

describe('NoteInput', () => {
  const body = emptyNoteDoc
  const titleOf = (title: string) => NoteInput.safeParse({ title, body })

  it('TC-U-2808: title rules', () => {
    const r = titleOf('  Q3 call  ')
    expect(r.success && r.data.title).toBe('Q3 call')
    for (const bad of ['', '   ', 'a\nb', 'a\rb', 'a'.repeat(121)]) expect(paths(titleOf(bad))).toEqual(['title'])
    expect(titleOf('ก'.repeat(120)).success).toBe(true)
    expect(paths(NoteInput.safeParse({ body }))).toEqual(['title'])
  })

  it('TC-U-2809: body text and size limits', () => {
    const textDoc = (n: number) => doc(p(t('a'.repeat(n))))
    expect(NoteInput.safeParse({ title: 'x', body: textDoc(NOTE_LIMITS.text) }).success).toBe(true)
    const long = NoteInput.safeParse({ title: 'x', body: textDoc(NOTE_LIMITS.text + 1) })
    expect(paths(long)).toEqual(['body'])
    expect(long.error?.issues[0]).toMatchObject({ params: { code: 'note_too_long' } })

    const link = (i: number) => t('a', [{ type: 'link', attrs: { href: `https://x.test/${i}` } }])
    const links = (n: number) => doc(p(...Array.from({ length: n }, (_, i) => link(i))))
    let n = 1
    while (new TextEncoder().encode(JSON.stringify(links(n))).length <= NOTE_LIMITS.stored) n++
    const big = NoteInput.safeParse({ title: 'x', body: links(n) })
    expect(paths(big)).toEqual(['body'])
    expect(big.error?.issues[0]).toMatchObject({ params: { code: 'note_too_large' } })
    expect(NoteInput.safeParse({ title: 'x', body: links(n - 1) }).success).toBe(true)
  })

  it('TC-U-2810: patch and pin shapes', () => {
    expect(NotePatch.safeParse({}).success).toBe(true)
    expect(NotePatch.safeParse({ title: 'x' }).success).toBe(true)
    expect(NotePatch.safeParse({ body: emptyNoteDoc }).success).toBe(true)
    expect(paths(NotePatch.safeParse({ pinned: true }))).toEqual(['pinned'])
    expect(NotePin.safeParse({ pinned: true }).success).toBe(true)
    expect(paths(NotePin.safeParse({ pinned: 'yes' }))).toEqual(['pinned'])
    expect(paths(NotePin.safeParse({ pinned: true, x: 1 }))).toEqual(['x'])
  })

  it('TC-U-2811: malformed documents fail without throwing', () => {
    for (const bad of [null, 'x', [], {}, { type: 'doc' }, { type: 'doc', content: [] }, { type: 'doc', content: [1] }]) {
      expect(NoteDoc.safeParse(bad).success).toBe(false)
    }
    const cases: Any[] = [
      doc({ type: 'paragraph', content: 'x' }),
      doc({ type: 'heading', content: [t('a')] }),
      doc({ type: 'heading', attrs: 5, content: [] }),
      doc({ type: 'blockquote', attrs: {}, content: [p()] }),
      doc({ type: 'bulletList', content: [p(t('a'))] }),
      doc({ type: 'bulletList', content: [{ type: 'listItem', extra: 1, content: [] }] }),
      doc({ type: 'bulletList', attrs: { start: 1.5 }, content: [] }),
      doc({ type: 'codeBlock', content: [t('a', [{ type: 'bold' }])] }),
      doc({ type: 'codeBlock', content: [{ type: 'hardBreak' }] }),
      doc(p(t(''))),
      doc(p({ type: 'text', text: 'a', marks: 'bold' })),
      doc(p(t('a', [null as unknown as Any]))),
      doc(p(t('a', [{ type: 'bold', attrs: {} }]))),
      doc(p(t('a', [{ type: 'link' }]))),
      doc(p(t('a', [{ type: 'link', attrs: { href: 'https://x.test', target: 1, rel: 1, class: 'c' } }]))),
      doc(p(t('a', [{ type: 'link', attrs: { href: 'https://x.test', title: 'tip' } }]))),
      doc({ type: 'horizontalRule', content: [] }),
    ]
    for (const c of cases) expect(NoteDoc.safeParse(c).success).toBe(false)
    expect(isAllowedHref('')).toBe(false)
  })

  it('TC-U-2812: depth of lists and list items counts, and a deep list does not overflow', () => {
    let n: Any = p(t('x'))
    for (let i = 0; i < 10_000; i++) n = { type: 'bulletList', content: [{ type: 'listItem', content: [n] }] }
    const r = NoteDoc.safeParse(doc(n))
    expect(r.success).toBe(false)
    expect(r.error?.issues).toHaveLength(1)
  })
})
