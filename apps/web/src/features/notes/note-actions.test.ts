import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api-client'
import { StubApi } from '@/test/stub-api'
import { changeNote } from './note-actions'
import { docOf, makeNote } from './cases-helpers'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, v)
  return data
}
const failing = (status: number, body: unknown, code?: string) => () => {
  throw new ApiError(status, body, code)
}
const add = (route: Record<string, unknown>, payload: unknown = { title: 't', body: docOf('x') }) =>
  changeNote(new StubApi(route).client(), 's1', 'add-note', form({ payload: JSON.stringify(payload) }))

describe('changeNote', () => {
  it('TC-U-2834 words a note_limit by scope, and a 404 as gone', async () => {
    expect(await add({ 'POST /stocks/s1/notes': failing(409, { code: 'note_limit', scope: 'stock', limit: 500 }) })).toMatchObject({ ok: false, message: 'This stock already has 500 notes.' })
    expect(await add({ 'POST /stocks/s1/notes': failing(409, { code: 'note_limit', scope: 'investor', limit: 5000 }) })).toMatchObject({ message: 'You already have 5000 notes, the most allowed.' })
    expect(await add({ 'POST /stocks/s1/notes': failing(404, { code: 'not_found' }) })).toMatchObject({ ok: false, gone: true, message: 'This note or stock no longer exists.' })
  })

  it('TC-U-2835 maps 400 paths to the title or body problem, size errors by code, and anything else to a generic text', async () => {
    const r = (errors: unknown[]) => add({ 'POST /stocks/s1/notes': failing(400, { code: 'validation_failed', errors }) })
    expect(await r([{ path: 'title', message: 'must be 1-120 characters, on one line' }])).toMatchObject({ errors: [{ field: 'title', problem: 'titleLength' }] })
    expect(await r([{ path: 'body', message: 'must be at most 50,000 characters of text' }])).toMatchObject({ errors: [{ field: 'body', problem: 'bodyTooLong' }] })
    expect(await r([{ path: 'body', message: 'must be at most 200 KB' }])).toMatchObject({ errors: [{ field: 'body', problem: 'bodyTooLarge' }] })
    expect(await r([{ path: 'body.content.3.type', message: 'is not an accepted note node' }])).toMatchObject({ errors: [{ field: 'body', problem: 'bodyInvalid' }] })
    expect(await add({ 'POST /stocks/s1/notes': failing(500, {}) })).toMatchObject({ ok: false, message: "Couldn't save the note. Try again." })
    expect(await add({ 'POST /stocks/s1/notes': failing(0, undefined, 'network_error') })).toMatchObject({ message: 'Could not reach the server. Check your connection and try again.' })
  })

  it('TC-U-2836 a delete answers the snapshot, a pin the new state, and a 401 is rethrown', async () => {
    const note = makeNote({ id: 'n1' })
    const api = new StubApi({ 'DELETE /notes/n1': { snapshot: note }, 'PUT /notes/n1/pin': { id: 'n1', pinned: true } }).client()
    expect(await changeNote(api, 's1', 'delete-note', form({ noteId: 'n1' }))).toEqual({ intent: 'delete-note', ok: true, note })
    expect(await changeNote(api, 's1', 'pin-note', form({ noteId: 'n1', payload: '{"pinned":true}' }))).toEqual({ intent: 'pin-note', ok: true, id: 'n1', pinned: true })
    await expect(add({ 'POST /stocks/s1/notes': failing(401, {}) })).rejects.toBeInstanceOf(ApiError)
  })
})
