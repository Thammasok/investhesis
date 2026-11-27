import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { i18n, resources } from '@/i18n/i18n'
import { problemText } from '@/i18n/messages'
import { ApiError } from '@/lib/api-client'

describe('problemText', () => {
  it('TC-U-1035 prefers the override, then the code, then the status', async () => {
    await i18n.changeLanguage('th')
    const t = i18n.t
    const text = (error: ApiError, overrides?: Record<string, string>) => problemText(error, t, overrides)
    const gone = text(new ApiError(404, { code: 'not_found', detail: 'Stock not found' }), { not_found: 'theses:entryGone' })
    expect(gone).toBe(t('theses:entryGone'))
    expect(text(new ApiError(409, { code: 'list_name_taken', detail: 'English detail' }))).toBe(t('problems:list_name_taken'))
    expect(text(new ApiError(0, undefined, 'network_error'))).toBe(t('problems:network_error'))
    expect(text(new ApiError(413, undefined))).toBe(t('problems:file_too_large'))
    expect(text(new ApiError(415, undefined))).toBe(t('problems:file_unsupported'))
    expect(text(new ApiError(500, { code: 'weird_code', detail: 'English detail' }))).toBe(t('problems:generic'))
    for (const out of [gone, t('problems:list_name_taken'), t('problems:generic')]) expect(out).toMatch(/[฀-๿]/)
    expect(problemText('not an error', t)).toBe(t('problems:generic'))
  })

  it('TC-U-1035 English wording matches today and parameters are filled', () => {
    const t = i18n.t
    expect(problemText(new ApiError(409, { code: 'list_name_taken' }), t)).toBe('A list with this name already exists.')
    expect(problemText(new ApiError(0, undefined, 'network_error'), t)).toBe('Could not reach the server. Check your connection and try again.')
    expect(problemText(new ApiError(413, undefined), t)).toBe('File is larger than 1 MB')
    expect(problemText(new ApiError(500, { code: 'x' }), t)).toBe('Something went wrong. Try again.')
    expect(
      problemText(new ApiError(400, { code: 'file_missing_headers', errors: [{ path: 'ticker' }, { path: 'market' }] }), t),
    ).toBe('Missing columns: ticker, market')
    expect(problemText(new ApiError(422, { code: 'file_too_many_rows' }), t)).toBe(
      'The file has more than 1,000 rows; the limit is 1,000',
    )
  })

  it('TC-U-1035 every problem code used in the sources has an entry in both languages', () => {
    const root = resolve(__dirname, '..')
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) {
          if (name !== 'components' || !dir.endsWith('src')) walk(path)
        } else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !path.includes('/i18n/locales/')) files.push(path)
      }
    }
    walk(root)
    const codes = new Set<string>()
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      for (const m of source.matchAll(/(?<!typeof b)\.code === '([a-z_]+)'/g)) codes.add(m[1])
      for (const m of source.matchAll(/code: '([a-z_]+)'/g)) codes.add(m[1])
      for (const m of source.matchAll(/ApiError\(\d+, undefined, '([a-z_]+)'\)/g)) codes.add(m[1])
    }
    const problemFile = readFileSync(join(root, 'features/imports/problem-message.ts'), 'utf8')
    for (const m of problemFile.matchAll(/case '([a-z_]+)'/g)) codes.add(m[1])
    const authFile = readFileSync(join(root, 'features/auth/auth-client.ts'), 'utf8')
    const union = /export type AuthErrorCode =([\s\S]*?)\n\n/.exec(authFile)?.[1] ?? ''
    for (const m of union.matchAll(/'([a-z_]+)'/g)) codes.add(m[1])
    expect(codes.size).toBeGreaterThan(10)
    for (const code of codes) {
      expect((resources.en.problems as Record<string, string>)[code], `en problems:${code}`).toBeTruthy()
      expect((resources.th.problems as Record<string, string>)[code], `th problems:${code}`).toBeTruthy()
    }
  })
})
