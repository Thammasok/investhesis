export type RunResult = { kind: 'use-shell' | 'use-env-file' | 'keep' | 'invalid' | 'create' | 'failed'; file?: string; message?: string }

export function run(options?: {
  root?: string
  env?: Record<string, string | undefined>
  randomBytes?: (size: number) => Uint8Array
  log?: (line: string) => void
}): RunResult
