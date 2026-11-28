import { i18n } from '@/i18n/i18n'
import { loose, type AnyT } from '@/i18n/loose-t'
import { ApiError } from '@/lib/api-client'

export const IMPORT_MAX_ROWS = 1000

const FILE_CODES = new Set([
  'network_error',
  'file_too_large',
  'file_unsupported',
  'file_too_many_rows',
  'file_empty',
  'file_missing',
  'file_missing_headers',
  'nothing_to_import',
])

/**
 * The message for a failed import call, in the language on screen. Preview and confirm share the
 * file-level problems; the `file_too_many_rows` problem carries no row count, so the message names
 * the limit only (G-3). Raw bodies are never shown.
 */
export function importProblemMessage(error: unknown, t: AnyT = i18n.t): string {
  const call = loose(t)
  if (!(error instanceof ApiError)) return call('problems:generic')
  if (FILE_CODES.has(error.code))
    return call(`problems:${error.code}`, {
      max: IMPORT_MAX_ROWS.toLocaleString('en-US'),
      columns: error.errors.map((e) => e.path).join(', '),
    })
  if (error.status === 413) return call('problems:file_too_large')
  if (error.status === 415) return call('problems:file_unsupported')
  return call('problems:generic')
}
