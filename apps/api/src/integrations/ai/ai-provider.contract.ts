import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiCheckStatus } from '@investhesis/domain'
import type { AiLog, AiProviderPort } from './ai-provider.port.ts'

export type ContractSpec = {
  name: string
  origin: string
  /** Path before the model segment, e.g. `/v1/models/`. */
  prefix: string
  /** The one header that carries the key, and what it must hold. */
  keyHeader: { name: string; value: (key: string) => string }
  /** Extra fixed headers the provider needs. */
  fixedHeaders?: Record<string, string>
  make: (fetchImpl: typeof fetch, log: AiLog) => AiProviderPort
}

const KEY = 'KEY-SENTINEL-1234567890'

type Call = { url: string; init: RequestInit }

function recorder(answer: () => Response | Promise<Response> = () => new Response('{}', { status: 200 })) {
  const calls: Call[] = []
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    return answer()
  }) as typeof fetch
  return { calls, fetchImpl }
}

function first(calls: Call[]): Call {
  const c = calls[0]
  if (!c) throw new Error('no request was made')
  return c
}

function logCapture() {
  const lines: unknown[] = []
  const log: AiLog = { info: (obj, msg) => void lines.push({ obj, msg }) }
  return { lines, log, text: () => JSON.stringify(lines) }
}

const headersOf = (init: RequestInit) => Object.fromEntries(new Headers(init.headers).entries())

/** The one definition of the status table (FR-004); each adapter's test file only calls this. */
export function runAiContract(spec: ContractSpec): void {
  const { name } = spec
  const table: [number, AiCheckStatus][] = [
    [200, 'connected'],
    [404, 'model_not_found'],
    [401, 'key_refused'],
    [403, 'key_refused'],
    [429, 'rate_limited'],
    [500, 'unavailable'],
    [503, 'unavailable'],
    [400, 'unavailable'],
    [201, 'unavailable'],
    [202, 'unavailable'],
    [204, 'unavailable'],
    [402, 'unavailable'],
    [408, 'unavailable'],
    [409, 'unavailable'],
    [418, 'unavailable'],
    [451, 'unavailable'],
    [599, 'unavailable'],
    [301, 'unavailable'],
    [302, 'unavailable'],
    [307, 'unavailable'],
    [308, 'unavailable'],
  ]

  describe(`ai adapter contract: ${name}`, () => {
    afterEach(() => vi.useRealTimers())

    it(`TC-U-2908 ${name}: request shape`, async () => {
      const { calls, fetchImpl } = recorder()
      const port = spec.make(fetchImpl, logCapture().log)
      await port.checkKey({ apiKey: KEY, model: 'm/x:1' })
      expect(calls).toHaveLength(1)
      expect(first(calls).url).toBe(`${spec.origin}${spec.prefix}m%2Fx%3A1`)
      expect(first(calls).init.redirect).toBe('error')
    })

    it(`TC-U-2929 ${name}: method and headers`, async () => {
      const { calls, fetchImpl } = recorder()
      await spec.make(fetchImpl, logCapture().log).checkKey({ apiKey: KEY, model: 'm' })
      const { url, init } = first(calls)
      const headers = headersOf(init)
      expect(init.method).toBe('GET')
      expect(init.body ?? null).toBeNull()
      expect(init.credentials).not.toBe('include')
      expect(headers[spec.keyHeader.name.toLowerCase()]).toBe(spec.keyHeader.value(KEY))
      for (const [k, v] of Object.entries(spec.fixedHeaders ?? {})) expect(headers[k.toLowerCase()]).toBe(v)
      const holders = Object.entries(headers).filter(([, v]) => v.includes(KEY))
      expect(holders.map(([k]) => k)).toEqual([spec.keyHeader.name.toLowerCase()])
      expect(url).not.toContain('KEY-SENTINEL')
      expect(Object.keys(headers)).not.toContain('referer')
      expect(Object.keys(headers)).not.toContain('cookie')
    })

    it.each(table)(`TC-U-2909 ${name}: status %i maps`, async (status, expected) => {
      const { fetchImpl } = recorder(() => new Response('{}', { status }))
      const got = await spec.make(fetchImpl, logCapture().log).checkKey({ apiKey: KEY, model: 'm' })
      expect(got).toBe(expected)
    })

    it(`TC-U-2936 ${name}: a rejected fetch is unavailable`, async () => {
      for (const err of [new TypeError('fetch failed'), Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }), new TypeError('redirect mode is set to error')]) {
        const fetchImpl = (async () => {
          throw err
        }) as typeof fetch
        expect(await spec.make(fetchImpl, logCapture().log).checkKey({ apiKey: KEY, model: 'm' })).toBe('unavailable')
      }
    })

    it(`TC-U-2930 ${name}: the host never follows the model`, async () => {
      for (const model of ['evil.test/x', '//evil.test', '@evil.test', 'x?y=1#z', '..%2F..%2Fx', 'a/../b']) {
        const { calls, fetchImpl } = recorder()
        await spec.make(fetchImpl, logCapture().log).checkKey({ apiKey: KEY, model })
        expect(calls).toHaveLength(1)
        const u = new URL(first(calls).url)
        expect(u.origin).toBe(spec.origin)
        expect(u.search).toBe('')
        expect(u.hash).toBe('')
        expect(u.pathname).toBe(`${spec.prefix}${encodeURIComponent(model)}`)
        expect(u.pathname.slice(spec.prefix.length)).not.toContain('/')
      }
    })

    it(`TC-U-2931 ${name}: dot-only models never reach the network`, async () => {
      for (const model of ['.', '..', '...']) {
        const { calls, fetchImpl } = recorder()
        const got = await spec.make(fetchImpl, logCapture().log).checkKey({ apiKey: KEY, model })
        expect(got).toBe('model_not_found')
        expect(calls).toHaveLength(0)
      }
    })

    it(`TC-U-2932 ${name}: a redirect is refused and never followed`, async () => {
      const { calls, fetchImpl } = recorder(() => new Response(null, { status: 301, headers: { location: 'https://evil.test/' } }))
      const cap = logCapture()
      expect(await spec.make(fetchImpl, cap.log).checkKey({ apiKey: KEY, model: 'm' })).toBe('unavailable')
      expect(calls).toHaveLength(1)
      expect(cap.text()).not.toContain('KEY-SENTINEL')
      expect(cap.text()).not.toContain('evil.test')
    })

    it(`TC-U-2910 ${name}: times out at 10 s`, async () => {
      vi.useFakeTimers()
      let seen: AbortSignal | undefined
      const fetchImpl = ((_u: unknown, init?: RequestInit) => {
        seen = init?.signal ?? undefined
        return new Promise<Response>((_res, rej) => {
          seen?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))
        })
      }) as typeof fetch
      const pending = spec.make(fetchImpl, logCapture().log).checkKey({ apiKey: KEY, model: 'm' })
      let done = false
      void pending.then(() => (done = true))
      await vi.advanceTimersByTimeAsync(9_999)
      expect(done).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(await pending).toBe('unavailable')
      expect(seen?.aborted).toBe(true)
    })

    it(`TC-U-2933 ${name}: 9,999 ms is still connected; a caller abort is unavailable and leaves no timer`, async () => {
      vi.useFakeTimers()
      const slow = ((_u: unknown, init?: RequestInit) =>
        new Promise<Response>((res, rej) => {
          const t = setTimeout(() => res(new Response('{}', { status: 200 })), 9_999)
          init?.signal?.addEventListener('abort', () => {
            clearTimeout(t)
            rej(new DOMException('aborted', 'AbortError'))
          })
        })) as typeof fetch
      const p = spec.make(slow, logCapture().log).checkKey({ apiKey: KEY, model: 'm' })
      await vi.advanceTimersByTimeAsync(9_999)
      expect(await p).toBe('connected')
      expect(vi.getTimerCount()).toBe(0)

      const hang = ((_u: unknown, init?: RequestInit) =>
        new Promise<Response>((_r, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as typeof fetch
      const caller = new AbortController()
      const q = spec.make(hang, logCapture().log).checkKey({ apiKey: KEY, model: 'm', signal: caller.signal })
      await vi.advanceTimersByTimeAsync(2_000)
      caller.abort()
      expect(await q).toBe('unavailable')
      expect(vi.getTimerCount()).toBe(0)
    })

    it(`TC-U-2911 ${name}: nothing secret in logs`, async () => {
      const { fetchImpl } = recorder(() => new Response('invalid x-api-key KEY-SENTINEL-1234567890', { status: 401 }))
      const cap = logCapture()
      await spec.make(fetchImpl, cap.log).checkKey({ apiKey: KEY, model: 'm' })
      expect(cap.lines).toHaveLength(1)
      const entry = cap.lines[0] as { obj: Record<string, unknown> }
      expect(entry.obj).toEqual({ provider: name, statusClass: '4xx', durationMs: expect.any(Number) })
      expect(cap.text()).not.toContain('KEY-SENTINEL')
      expect(cap.text()).not.toContain('invalid x-api-key')
    })

    it(`TC-U-2935 ${name}: the log carries the status class only`, async () => {
      for (const [status, cls] of [[200, '2xx'], [204, '2xx'], [418, '4xx'], [599, '5xx']] as const) {
        const { fetchImpl } = recorder(() => new Response(null, { status }))
        const cap = logCapture()
        await spec.make(fetchImpl, cap.log).checkKey({ apiKey: KEY, model: 'm' })
        expect((cap.lines[0] as { obj: { statusClass: string } }).obj.statusClass).toBe(cls)
      }
    })

    it(`TC-U-2934 ${name}: the body is dropped, not read`, async () => {
      let cancelled = false
      const stream = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(8)), cancel: () => void (cancelled = true) })
      const { fetchImpl } = recorder(() => new Response(stream, { status: 200 }))
      expect(await spec.make(fetchImpl, logCapture().log).checkKey({ apiKey: KEY, model: 'm' })).toBe('connected')
      await Promise.resolve()
      expect(cancelled).toBe(true)

      const { fetchImpl: bad } = recorder(() => new Response('{not json', { status: 200 }))
      expect(await spec.make(bad, logCapture().log).checkKey({ apiKey: KEY, model: 'm' })).toBe('connected')
    })

    it(`${name}: a throwing log never breaks the check`, async () => {
      const { fetchImpl } = recorder()
      const log: AiLog = {
        info: () => {
          throw new Error('log down')
        },
      }
      expect(await spec.make(fetchImpl, log).checkKey({ apiKey: KEY, model: 'm' })).toBe('connected')
    })
  })
}

