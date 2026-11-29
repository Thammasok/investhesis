import { afterEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../app.ts'
import { loadConfig } from '../config/env.ts'
import { baseEnv } from '../../test/env.ts'

let app: FastifyInstance
afterEach(() => app.close())

describe('request header redaction in the log', () => {
  it('TC-A-1104 the referer header is redacted in the API log', async () => {
    const logs: string[] = []
    app = await buildApp({ config: loadConfig(baseEnv), logStream: { write: (line: string) => void logs.push(line) } })
    const referer = 'http://localhost:5173/chains?view=graph&chain=ai%20%26%20semis&q=nvda'
    await app.inject({ method: 'GET', url: '/stocks', headers: { referer, authorization: 'Bearer SENTINEL-TOKEN', cookie: 'sid=SENTINEL-COOKIE', 'user-agent': 'tc-1104' } })
    const text = logs.join('\n')
    expect(text).toContain('"referer":"[redacted]"')
    for (const part of ['chain=', 'nvda', 'semis', 'localhost:5173', 'view=graph']) expect(text).not.toContain(part)
    expect(text).not.toContain('SENTINEL-TOKEN')
    expect(text).not.toContain('SENTINEL-COOKIE')
    expect(text).toContain('tc-1104')
  })
})
