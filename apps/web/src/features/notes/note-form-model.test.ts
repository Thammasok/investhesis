import { describe, expect, it } from 'vitest'
import { checkValues, cutTitle, isDirty, patchBody, sameDoc } from './note-form-model'
import { docOf, makeNote } from './cases-helpers'

describe('note form model', () => {
  it('TC-U-2830 a title is cut to 120 code points on one line', () => {
    expect(cutTitle('a'.repeat(130))).toHaveLength(120)
    expect(cutTitle('one\r\ntwo')).toBe('one two')
    expect([...cutTitle('😀'.repeat(130))]).toHaveLength(120)
  })

  it('TC-U-2831 documents compare by content, not by key order (the server stores jsonb)', () => {
    const a = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'https://a.test', target: '_blank' } }] }] }] } as never
    const b = { content: [{ content: [{ marks: [{ attrs: { target: '_blank', href: 'https://a.test' }, type: 'link' }], text: 'x', type: 'text' }], type: 'paragraph' }], type: 'doc' } as never
    expect(sameDoc(a, b)).toBe(true)
    expect(sameDoc(a, docOf('x'))).toBe(false)
  })

  it('TC-U-2832 patchBody names only changed fields; a padded or restored title changes nothing', () => {
    const note = makeNote({ title: 'Valuation notes', text: 'FCF' })
    expect(patchBody(note, { title: 'Valuation notes ', body: note.body })).toEqual({})
    expect(patchBody(note, { title: 'New', body: note.body })).toEqual({ title: 'New' })
    expect(patchBody(note, { title: 'Valuation notes', body: docOf('FCF more') })).toEqual({ body: docOf('FCF more') })
    expect(isDirty(note, { title: 'Valuation notes ', body: note.body })).toBe(false)
    expect(isDirty(note, { title: 'x', body: note.body })).toBe(true)
    expect(isDirty(null, { title: '', body: docOf('') })).toBe(false)
    expect(isDirty(null, { title: '', body: docOf('a') })).toBe(true)
  })

  it('TC-U-2833 checkValues names the title and body problems as catalogue keys', () => {
    expect(checkValues({ title: '   ', body: docOf('') })).toEqual({ ok: false, problems: { title: 'titleRequired' } })
    expect(checkValues({ title: 'a'.repeat(121), body: docOf('') })).toEqual({ ok: false, problems: { title: 'titleLength' } })
    expect(checkValues({ title: 'ok', body: docOf('x'.repeat(50_001)) })).toEqual({ ok: false, problems: { body: 'bodyTooLong' } })
    const ok = checkValues({ title: ' ok ', body: docOf('') })
    expect(ok.ok && ok.value.title).toBe('ok')
  })
})
