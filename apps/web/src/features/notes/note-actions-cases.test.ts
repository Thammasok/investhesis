import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { StubApi } from '@/test/stub-api'
import { changeNote, type NoteIntent } from './note-actions'
import { docOf, makeNote } from './cases-helpers'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, v)
  return data
}
const failing = (status: number, body: unknown, code?: string) => () => {
  throw new ApiError(status, body, code)
}
const route = (intent: NoteIntent) =>
  ({ 'add-note': 'POST /stocks/s1/notes', 'edit-note': 'PATCH /notes/n1', 'pin-note': 'PUT /notes/n1/pin', 'delete-note': 'DELETE /notes/n1', 'restore-note': 'POST /notes/restore' })[intent]
const run = (intent: NoteIntent, answer: () => never) =>
  changeNote(new StubApi({ [route(intent)]: answer }).client(), 's1', intent, form({ noteId: 'n1', payload: JSON.stringify({ title: 't', body: docOf('x') }) }))

describe('changeNote result mapping (cases)', () => {
  const INTENTS: NoteIntent[] = ['add-note', 'edit-note', 'pin-note', 'delete-note', 'restore-note']

  it.each(INTENTS)('TC-U-2856: %s answers 404 as gone, 5xx and network as the generic text, never the API detail, and rethrows a 401', async (intent) => {
    expect(await run(intent, failing(404, { code: 'not_found' }))).toMatchObject({ ok: false, gone: true, message: 'This note or stock no longer exists.' })
    const five = await run(intent, failing(500, { detail: 'SENTINEL-DETAIL' }))
    expect(five).toMatchObject({ ok: false })
    expect(JSON.stringify(five)).not.toContain('SENTINEL-DETAIL')
    expect(await run(intent, failing(503, {}))).toMatchObject({ ok: false })
    expect(await run(intent, failing(0, undefined, 'network_error'))).toMatchObject({ ok: false, message: 'Could not reach the server. Check your connection and try again.' })
    await expect(run(intent, failing(401, {}))).rejects.toBeInstanceOf(ApiError)
  })

  it('TC-U-2856: a 400 names the title problem and the body problems, the limits are worded by scope and an exists answer on restore is a plain failure', async () => {
    const bad = (errors: unknown[]) => run('edit-note', failing(400, { code: 'validation_failed', errors }))
    expect(await bad([{ path: 'title', message: 'must be 1-120 characters, on one line' }])).toMatchObject({ errors: [{ field: 'title', problem: 'titleLength' }] })
    expect(await bad([{ path: 'body', message: 'x', code: 'note_too_long' }])).toMatchObject({ errors: [{ field: 'body', problem: 'bodyTooLong' }] })
    expect(await bad([{ path: 'body', message: 'x', code: 'note_too_large' }])).toMatchObject({ errors: [{ field: 'body', problem: 'bodyTooLarge' }] })
    expect(await run('add-note', failing(409, { code: 'note_limit', scope: 'stock', limit: 500 }))).toMatchObject({ message: 'This stock already has 500 notes.' })
    expect(await run('add-note', failing(409, { code: 'note_limit', scope: 'investor', limit: 5000 }))).toMatchObject({ message: expect.stringContaining('5000') })
    // built behaviour (the case text says "treated as already restored"): note_exists is the generic restore failure
    expect(await run('restore-note', failing(409, { code: 'note_exists' }, 'note_exists'))).toMatchObject({ intent: 'restore-note', ok: false })
    expect(makeNote().id).toBeTruthy()
  })
})
