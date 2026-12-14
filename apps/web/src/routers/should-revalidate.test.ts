import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShouldRevalidateFunctionArgs } from 'react-router'
import { revalidateOnSubmitWhenOnline } from './should-revalidate'

const url = new URL('http://localhost/chains')
const submit = (actionResult: unknown): ShouldRevalidateFunctionArgs =>
  ({ currentUrl: url, nextUrl: url, currentParams: {}, nextParams: {}, formMethod: 'POST', actionResult, defaultShouldRevalidate: true }) as ShouldRevalidateFunctionArgs

describe('revalidateOnSubmitWhenOnline', () => {
  afterEach(() => vi.unstubAllGlobals())
  const offline = () => vi.stubGlobal('navigator', { ...navigator, onLine: false })

  it('TC-E-1333 (unit): a save the server answered re-reads even when the browser says it is offline', () => {
    offline()
    expect(revalidateOnSubmitWhenOnline(submit({ intent: 'move-chain', ok: true, chainId: 'c', order: 3 }))).toBe(true)
  })

  it('TC-E-1333 (unit): a failed save made offline re-reads nothing', () => {
    offline()
    expect(revalidateOnSubmitWhenOnline(submit({ intent: 'move-chain', ok: false, message: 'x' }))).toBe(false)
    expect(revalidateOnSubmitWhenOnline(submit(undefined))).toBe(false)
  })

  it('TC-E-1333 (unit): online, a save re-reads', () => {
    expect(revalidateOnSubmitWhenOnline(submit({ ok: false }))).toBe(true)
  })
})
