import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Backup, BackupV11 } from './export.ts'
import { MESSAGES } from './messages.ts'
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
const li = (...content: Any[]) => ({ type: 'listItem', content })
const paths = (r: { error?: { issues: { path: PropertyKey[] }[] } }) => r.error?.issues.map((i) => i.path.join('.'))
const ok = (v: unknown) => NoteDoc.safeParse(v).success
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length
const link = (href: string) => ({ type: 'link', attrs: { href } })

describe('NoteDoc attributes and structure (cases)', () => {
  it('TC-U-2840: every node and mark alone round trips, and a wrong attribute fails at its path', () => {
    const good: Any[] = [
      doc({ type: 'orderedList', attrs: { start: 3, type: null }, content: [li(p(t('a')))] }),
      doc({ type: 'bulletList', content: [li(p(t('a')))] }),
      doc({ type: 'codeBlock', attrs: { language: null }, content: [t('x')] }),
      doc(p(t('a', [{ type: 'link', attrs: { href: 'https://x.test', target: '_blank', rel: 'noopener', class: null } }]))),
      doc(p(t('a', [{ type: 'code' }, { type: 'bold' }]))),
      doc(p(t('a', [{ type: 'bold' }, { type: 'italic' }, { type: 'strike' }]))),
      doc({ type: 'bulletList', content: [li(p(t('a')))] }, { type: 'horizontalRule' }, { type: 'orderedList', content: [li(p(t('b')))] }),
      doc({ type: 'bulletList', content: [li(p(t('a')), { type: 'bulletList', content: [li(p(t('n')))] })] }),
      doc({ type: 'blockquote', content: [{ type: 'blockquote', content: [p(t('q'))] }] }),
    ]
    for (const d of good) {
      const r = NoteDoc.safeParse(d)
      expect(r.success && r.data).toEqual(d)
    }
    expect(paths(NoteDoc.safeParse(doc({ type: 'orderedList', attrs: { start: '3' }, content: [li(p())] })))).toEqual([
      'content.0.attrs.start',
    ])
    expect(paths(NoteDoc.safeParse(doc({ type: 'codeBlock', attrs: { language: 'js' }, content: [t('x')] })))).toEqual([
      'content.0.attrs.language',
    ])
    expect(
      paths(NoteDoc.safeParse(doc(p(t('a', [{ type: 'link', attrs: { href: 'https://x.test', class: 'x' } }]))))),
    ).toEqual(['content.0.content.0.marks.0.attrs.class'])
  })

  it('TC-U-2841: heading level boundaries', () => {
    const at = (level: unknown) => doc({ type: 'heading', attrs: { level }, content: [t('a')] })
    expect([1, 2, 3, 4, '2', null].map((l) => ok(at(l)))).toEqual([false, true, true, false, false, false])
    expect(paths(NoteDoc.safeParse(at(1)))).toEqual(['content.0.attrs.level'])
    expect(paths(NoteDoc.safeParse(at(null)))).toEqual(['content.0.attrs.level'])
    expect(paths(NoteDoc.safeParse(doc({ type: 'heading', content: [t('a')] })))).toEqual(['content.0.attrs'])
  })

  it('TC-U-2842: structural emptiness', () => {
    expect(ok({ type: 'doc', content: [] })).toBe(false)
    expect(ok(doc({ type: 'bulletList', content: [] }))).toBe(true) // pinned: design.md only requires one block in the doc, so an empty list or item is accepted (TC row said refused; see report G-10)
    expect(ok(doc({ type: 'bulletList', content: [li()] }))).toBe(true)
    expect(ok(doc(p(t(''))))).toBe(false)
    expect(ok(doc({ type: 'codeBlock', content: [t('a', [{ type: 'bold' }])] }))).toBe(false)
    expect(ok(doc({ type: 'paragraph' }))).toBe(true)
    expect(ok(emptyNoteDoc)).toBe(true)
  })

  it('TC-U-2843: nesting depth counts every container level, whichever mix', () => {
    const quote = (n: number) => {
      let d: Any = p(t('x'))
      for (let i = 0; i < n; i++) d = { type: 'blockquote', content: [d] }
      return doc(d)
    }
    expect([19, 20, 21].map((n) => ok(quote(n)))).toEqual([true, true, false])
    let lists: Any = p(t('x'))
    for (let i = 0; i < 10; i++) lists = { type: 'bulletList', content: [li(lists)] }
    expect(ok(doc(lists))).toBe(true) // 20 levels: 10 lists + 10 items
    let mixed: Any = p(t('x'))
    for (let i = 0; i < 10; i++) mixed = { type: 'bulletList', content: [li(mixed)] }
    mixed = { type: 'blockquote', content: [mixed] }
    const r = NoteDoc.safeParse(doc(mixed))
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe(MESSAGES.noteTooDeep)
    const started = performance.now()
    expect(ok(quote(5_000))).toBe(false)
    expect(performance.now() - started).toBeLessThan(1_000)
  })

  it('TC-U-2844: link address matrix, no exception on any input', () => {
    const long = 'https://x.test/' + 'a'.repeat(4_990)
    const cases: [string, boolean][] = [
      ['https://ir.adobe.com/a?b=1#c', true],
      ['HTTPS://X.TEST', true],
      ['mailto:', true],
      ['mailto:a@b.test?subject=x', true],
      ['java\tscript:alert(1)', false],
      ['java\nscript:x', false],
      ['\u0000https://x.test', false],
      ['https://x.test\u0000', true], // pinned: only the scheme is checked
      ['https:/x.test', true],
      ['https:x', true],
      ['', false],
      ['   ', false],
      [long, true],
      ['https://exämple.test', true],
      ['vbscript:x', false],
      ['blob:https://x.test/1', false],
      ['file:///etc/passwd', false],
      ['tel:+66', false],
    ]
    for (const [href, want] of cases) expect([href.slice(0, 20), isAllowedHref(href)]).toEqual([href.slice(0, 20), want])
  })

  it('TC-U-2845: title boundaries by code points', () => {
    const title = (s: string) => NoteInput.safeParse({ title: s, body: emptyNoteDoc })
    expect(title('x').success).toBe(true)
    expect(title('😀'.repeat(120)).success).toBe(true)
    expect(title('😀'.repeat(121)).success).toBe(false)
    expect(title('ก่'.repeat(60)).success).toBe(true)
    expect(title('ก่'.repeat(61)).success).toBe(false)
    expect(title(' \tQ3  ').data?.title).toBe('Q3')
    expect(title('a b').success).toBe(true)
    expect(title('a\u0085b').success).toBe(true)
    expect(title('a b').success).toBe(true)
    expect(title('a\r').data?.title).toBe('a') // trimmed before the line check
    expect(title('a\rb').success).toBe(false)
    expect(title('a\nb').success).toBe(false)
  })

  it('TC-U-2846: body text limit counts code points and the joining newline', () => {
    const input = (d: unknown) => NoteInput.safeParse({ title: 'x', body: d })
    const one = (n: number) => doc(p(t('a'.repeat(n))))
    expect([49_999, 50_000].map((n) => input(one(n)).success)).toEqual([true, true])
    const over = input(one(50_001))
    expect(paths(over)).toEqual(['body'])
    expect(over.error?.issues[0]).toMatchObject({ params: { code: 'note_too_long' } })
    // two paragraphs: 25,000 + newline + 25,000 = 50,001
    expect(input(doc(p(t('a'.repeat(25_000))), p(t('a'.repeat(25_000))))).success).toBe(false)
    expect(input(doc(p(t('a'.repeat(25_000))), p(t('a'.repeat(24_999))))).success).toBe(true)
    // astral characters count once
    expect(input(one(1)).success && input(doc(p(t('😀'.repeat(50_000))))).success).toBe(true)
    expect(input(doc(p(t('😀'.repeat(50_001))))).success).toBe(false)
    // hard breaks and code blocks count their newline and text
    expect(input(doc(p(t('a'.repeat(25_000)), { type: 'hardBreak' }, t('a'.repeat(24_999))))).success).toBe(true)
    expect(input(doc(p(t('a'.repeat(25_000)), { type: 'hardBreak' }, t('a'.repeat(25_000))))).success).toBe(false)
    expect(input(doc({ type: 'codeBlock', content: [t('a'.repeat(50_001))] })).success).toBe(false)
  })

  it('TC-U-2847: stored size limit is in bytes', () => {
    const sized = (target: number) => {
      const node = (s: string) => t(s, [{ type: 'bold' }])
      const n = Math.floor(target / 60)
      const content = Array.from({ length: n }, () => node('a'))
      const base = bytes(doc(p(...content, node(''))))
      // the last text node is padded with ASCII to reach the exact size
      const pad = target - (base - 0)
      content.push(node('a'.repeat(Math.max(pad, 0) + 0)))
      return doc(p(...content.slice(0, -1), node('a'.repeat(Math.max(pad, 1)))))
    }
    const exact = sized(NOTE_LIMITS.stored)
    expect(bytes(exact)).toBe(NOTE_LIMITS.stored)
    expect(NoteInput.safeParse({ title: 'x', body: exact }).success).toBe(true)
    const plus = sized(NOTE_LIMITS.stored + 1)
    expect(bytes(plus)).toBe(NOTE_LIMITS.stored + 1)
    const r = NoteInput.safeParse({ title: 'x', body: plus })
    expect(r.error?.issues[0]).toMatchObject({ params: { code: 'note_too_large' } })
    const thai = doc(p(t('ก'.repeat(50_000))))
    expect(bytes(thai)).toBeLessThan(NOTE_LIMITS.stored)
    expect(NoteInput.safeParse({ title: 'x', body: thai }).success).toBe(true)
  })
})

describe('noteText and noteExcerpt (cases)', () => {
  it('TC-U-2848: noteText matrix', () => {
    const d = (...c: Any[]) => NoteDoc.parse(doc(...c))
    expect(
      noteText(d({ type: 'orderedList', content: [li(p(t('a')), { type: 'bulletList', content: [li(p(t('b')))] })] })),
    ).toBe('a\nb')
    expect(noteText(d({ type: 'blockquote', content: [p(t('x')), p(t('y'))] }))).toBe('x\ny')
    expect(noteText(d({ type: 'codeBlock', content: [t('l1\nl2\nl3')] }))).toBe('l1\nl2\nl3')
    expect(noteText(d({ type: 'horizontalRule' }, { type: 'horizontalRule' }))).toBe('\n')
    expect(noteText(d(p(t('a')), p(), p(t('b'))))).toBe('a\n\nb')
    expect(noteText(d(p(t('go', [{ type: 'bold' }, link('https://secret.test')]))))).toBe('go')
    expect(noteText(d(p(t('end'), { type: 'hardBreak' })))).toBe('end\n')
    expect(noteText(d(p(t('😀'))))).toBe('😀')
    expect(noteText(emptyNoteDoc)).toBe('')
  })

  it('TC-U-2849b: the excerpt equals the array-spread definition on mixed input', () => {
    const reference = (text: string) => [...text.replace(/\s+/g, ' ').trim()].slice(0, 160).join('')
    const parts = ['a', ' ', '\n', '\u00a0', 'ก่', '😀', '\ud83d', '\ude00', 'xyz', '\u2028', '\ufeff']
    let seed = 7
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648)
    for (let i = 0; i < 400; i++) {
      const len = next() % 400
      let text = ''
      for (let k = 0; k < len; k++) text += parts[next() % parts.length]
      expect(noteExcerpt(text)).toBe(reference(text))
    }
    for (const n of [0, 1, 79, 80, 159, 160, 161, 200]) {
      expect(noteExcerpt('😀'.repeat(n))).toBe(reference('😀'.repeat(n)))
      expect(noteExcerpt('a😀'.repeat(n))).toBe(reference('a😀'.repeat(n)))
    }
  })

  it('TC-U-2849: excerpt boundaries', () => {
    expect([...noteExcerpt('a'.repeat(159))]).toHaveLength(159)
    expect(noteExcerpt('a'.repeat(160))).toBe('a'.repeat(160))
    expect(noteExcerpt('a'.repeat(161))).toBe('a'.repeat(160))
    const emoji = noteExcerpt('😀'.repeat(161))
    expect([...emoji]).toHaveLength(160)
    expect(emoji).toBe('😀'.repeat(160))
    expect(noteExcerpt('')).toBe('')
    expect(noteExcerpt('\n \t')).toBe('')
    const thai = noteExcerpt('ก่'.repeat(100))
    expect([...thai]).toHaveLength(160)
    expect(noteExcerpt('a \n\t b')).toBe('a b')
    expect(noteExcerpt('x'.repeat(200)).endsWith('…')).toBe(false)
  })
})

describe('NoteInput, NotePatch, NotePin and BackupV11 (cases)', () => {
  const body = emptyNoteDoc
  const title = 'Q3'

  it('TC-U-2850: NoteInput required keys and types', () => {
    const path = (v: unknown) => paths(NoteInput.safeParse(v))
    expect(path({})).toEqual(expect.arrayContaining(['title', 'body']))
    expect(path({ title })).toEqual(['body'])
    expect(path({ body })).toEqual(['title'])
    expect(path({ title: 5, body })).toEqual(['title'])
    expect(path({ title, body: null })).toEqual(['body'])
    expect(path({ title, body: '<p>x</p>' })).toEqual(['body'])
    expect(path({ title, body, extra: 1 })).toEqual(['extra'])
    expect(path({ title, body, pinned: true })).toEqual(['pinned'])
  })

  it('TC-U-2851: NotePatch matrix', () => {
    const patch = (v: unknown) => NotePatch.safeParse(v)
    for (const good of [{}, { title: 'x' }, { body }, { title: 'x', body }, { body: emptyNoteDoc }, { title: undefined }]) {
      expect(patch(good).success).toBe(true)
    }
    expect(patch({ title: '  x ' }).data?.title).toBe('x')
    expect(paths(patch({ title: '' }))).toEqual(['title'])
    expect(paths(patch({ title: '  ' }))).toEqual(['title'])
    for (const key of ['id', 'stockId', 'pinned']) expect(paths(patch({ [key]: 'x' }))).toEqual([key])
  })

  it('TC-U-2852: NotePin', () => {
    expect(NotePin.safeParse({ pinned: true }).success).toBe(true)
    expect(NotePin.safeParse({ pinned: false }).success).toBe(true)
    for (const bad of [{}, { pinned: 1 }, { pinned: 'true' }, { pinned: null }]) {
      expect(paths(NotePin.safeParse(bad))).toEqual(['pinned'])
    }
    expect(paths(NotePin.safeParse({ pinned: true, x: 1 }))).toEqual(['x'])
  })

  it('TC-U-2853: BackupV11 extras', () => {
    const at = '2026-12-12T00:00:00.000Z'
    const id = '00000000-0000-4000-8000-000000000001'
    const note = { id, stockId: id, title: 'T', body, text: '', pinned: false, createdAt: at, updatedAt: at }
    const v = (over: Any = {}) => ({
      format: 'investhesis-backup', formatVersion: 11, exportedAt: at, chains: [], stocks: [], lists: [],
      settings: { concentrationThreshold: 40, usdThbRate: null, usdThbRateUpdatedAt: null },
      theses: [], outsideCompanies: [], relations: [], watchPoints: [], transactions: [], portfolios: [],
      ceoYears: [], financials: { lineItems: [], periods: [] }, notes: [], ...over,
    })
    const path = (x: unknown) => BackupV11.safeParse(x).error?.issues.map((i) => i.path.join('.'))
    expect(BackupV11.safeParse(v()).success).toBe(true)
    expect(BackupV11.safeParse(v({ notes: [note] })).success).toBe(true)
    const { text: _text, ...noText } = note
    expect(path(v({ notes: [noText] }))).toContain('notes.0.text')
    expect(path(v({ notes: [{ ...note, body: doc({ type: 'image' }) }] }))).toContain('notes.0.body.content.0.type')
    expect(path(v({ notes: undefined }))).toContain('notes')
    expect(path(v({ notes: [{ ...note, userId: 'u' }] }))).toContain('notes.0.userId')
    expect(path(v({ notes: [{ ...note, body_text: 'x' }] }))).toContain('notes.0.body_text')
    expect(Backup.shape.notes).toBe(BackupV11.shape.notes)
    expect(BackupV11.safeParse(v({ formatVersion: 10 })).success).toBe(false)
  })

  it('TC-U-2854: constants and purity', () => {
    expect(NOTE_LIMITS).toMatchObject({ title: 120, text: 50_000, stored: 204_800, perStock: 500, perInvestor: 5_000 })
    expect([...NOTE_NODES].sort()).toEqual(
      ['doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'codeBlock', 'horizontalRule', 'hardBreak', 'text'].sort(),
    )
    expect([...NOTE_MARKS]).toEqual(['bold', 'italic', 'strike', 'code', 'link'])
    expect(NOTE_MARKS).not.toContain('underline')
    expect(NOTE_NODES).not.toContain('image')
    const src = readFileSync(new URL('./notes.ts', import.meta.url), 'utf8')
    const imports = [...src.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1])
    expect(imports.sort()).toEqual(['./messages.ts', './vocabulary.ts', 'zod'])
    expect(src).not.toMatch(/\benum\s+\w|\bnamespace\s+\w|constructor\s*\(\s*(public|private|readonly)/)
  })
})
