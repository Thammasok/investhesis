import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { conversionReceived } from '../packages/domain/src/index.ts'
import { OV_SENTINEL } from './lib/ov.ts'

// Runs last: it is in the `final` project, which starts after `parallel` and `serial` and runs its files in name order
// on one worker, so the log holds everything the API printed while every other spec ran (TC-E-010 and TC-E-021 among
// them).
test('TC-E-023: the API output never contains a token or a password', () => {
  const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8')

  expect(log.length).toBeGreaterThan(0)
  // A JWT is three dot-separated base64url parts starting `eyJ`; a bare `eyJ` can occur by chance in a random
  // multipart boundary, which made this check flaky.
  expect(log).not.toMatch(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/)
  for (const password of ['Abc12345', 'Xyz98765', 'Wrong12345', 'Different1', 'Different123']) {
    expect(log, password).not.toContain(password)
  }
  const authorization = [...log.matchAll(/"?authorization"?\s*[:=]\s*("[^"]*"|\S+)/gi)].map((m) => m[1])
  expect(authorization.length, 'request logs include the header, redacted').toBeGreaterThan(0)
  for (const value of authorization) expect(value?.replace(/,$/, '')).toBe('"[redacted]"')
})

// CEO Style T-007: ce-privacy types these into the dialog; after every spec has run, no log line holds them.
test('TC-E-2480: no CEO name or note typed by an E2E run reaches the API or dev-server output', () => {
  const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')
  for (const sentinel of ['SENTINEL-CEO-NAME-E2E', 'SENTINEL-CEO-NOTE-E2E']) expect(log, sentinel).not.toContain(sentinel)
})

// Financials T-010: fin-privacy types these into an import and a period dialog; after every spec has run, no log line holds them.
test('TC-E-2670: no financials label, source note or file name typed by an E2E run reaches the API or dev-server output', () => {
  const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')
  for (const sentinel of ['SENTINEL-FIN-LABEL-E2E', 'SENTINEL-FIN-SOURCE-E2E', 'SENTINEL-FIN-FILE-E2E']) expect(log, sentinel).not.toContain(sentinel)
})

// Stock notes T-008: nt-privacy types these into notes and the search box; after every spec has run, no log line holds them.
test('TC-E-2863: no note title, body or search text typed by an E2E run reaches the API or dev-server output', () => {
  const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')
  for (const sentinel of ['SENTINEL-NT-TITLE-E2E', 'SENTINEL-NT-BODY-E2E', 'SENTINEL-NT-QUERY-E2E']) expect(log, sentinel).not.toContain(sentinel)
})

// AI providers T-007: ai-privacy types this key into the Connect dialog; after every spec has run, no log line holds it or a slice.
test('TC-E-2931: no AI key typed by an E2E run, nor a slice of it, reaches the API or dev-server output', () => {
  const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')
  for (const sentinel of ['KEY-SENTINEL-e2e-0000000000-ok', 'KEY-SENTINEL-e2e', 'SENTINEL-e2e-0000']) expect(log, sentinel).not.toContain(sentinel)
  // Outbound check lines name the provider, the status class and the time, and nothing else.
  for (const line of log.split('\n').filter((l) => l.includes('ai key check'))) expect(line).not.toMatch(/sk-|AIza|apiKey|authorization/i)
})

// Portfolio cash T-008: cash-privacy types these into the cash dialogs; after every spec has run, no log line holds them, nor the computed received amount.
test('TC-E-3218: no cash note, amount or rate typed by an E2E run, nor the computed received amount, reaches the API or dev-server output', () => {
  const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')
  const received = conversionReceived('THB', '7777.7777', '35.123456')
  for (const sentinel of ['SENTINEL-NOTE-E3218', '7777.7777', '35.123456', received]) expect(log, sentinel).not.toContain(sentinel)
})

// Portfolio overview T-005: ov-privacy seeds a portfolio, a deposit, shares and a price with these values through the API and shows them on /portfolios;
// after every spec has run, no log line holds them (NFR-003). The sentinels are `OV_SENTINEL` in lib/ov.ts.
test('TC-E-3195: no portfolio name, deposit, share count or price of the overview data reaches the API or dev-server output', () => {
  const log = readFileSync(join(__dirname, '.output/dev-server.log'), 'utf8')
    .split('\n')
    .filter((l) => !l.includes('[vite]'))
    .join('\n')
  expect(log.length).toBeGreaterThan(0)
  for (const sentinel of Object.values(OV_SENTINEL)) expect(log, sentinel).not.toContain(sentinel)
})
