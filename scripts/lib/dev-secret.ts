import { parseEnv } from 'node:util'

/** The development AI secret (ai-providers v1.1): decide whether to make `apps/api/.env.dev-secrets`. Pure: no I/O. */

export const SECRET_KEY = 'AI_KEY_SECRET'
export const SECRET_FILE = 'apps/api/.env.dev-secrets'

export type EnvText = Readonly<{ name: string; text: string }>

export type DevSecretPlan =
  | { kind: 'use-shell'; message: string }
  | { kind: 'use-env-file'; file: string; message: string }
  | { kind: 'keep'; message: string }
  | { kind: 'invalid'; message: string }
  | { kind: 'create'; message: string }

/** Same rule as `aiKeySecret` in apps/api/src/config/env.ts: standard base64 that decodes to exactly 32 bytes. */
export function isValidSecret(value: string): boolean {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return false
  return Buffer.from(value, 'base64').length === 32
}

/** The value of AI_KEY_SECRET in a .env text; an empty value or a comment counts as unset. */
export function readSecret(text: string): string | undefined {
  let value: string | undefined
  try {
    value = parseEnv(text)[SECRET_KEY]
  } catch {
    return undefined
  }
  return value === undefined || value === '' ? undefined : value
}

export function secretFileText(bytes: Uint8Array): string {
  return [
    '# Made by scripts/ai-dev-secret.mjs for local development. Seals the AI keys saved on Settings > AI.',
    '# Deleting it makes every saved key unreadable. Production sets AI_KEY_SECRET in its environment.',
    `${SECRET_KEY}=${Buffer.from(bytes).toString('base64')}`,
    '',
  ].join('\n')
}

/**
 * Order of the dev command's env sources (Node: the environment beats every file, a later `--env-file` beats an
 * earlier one): shell, apps/api/.env, repo-root .env, then the secret file. `envFiles` is that file order, strongest
 * first. A message names files only, never a value.
 */
export function planDevSecret(input: {
  shellValue: string | undefined
  envFiles: readonly EnvText[]
  secretFile: string | null
}): DevSecretPlan {
  if (input.shellValue) return { kind: 'use-shell', message: `${SECRET_KEY} is set in the environment: no secret file made` }
  for (const file of input.envFiles) {
    if (readSecret(file.text) !== undefined) {
      return { kind: 'use-env-file', file: file.name, message: `${SECRET_KEY} is set in ${file.name}: no secret file made` }
    }
  }
  if (input.secretFile === null) return { kind: 'create', message: `made ${SECRET_FILE}` }
  const value = readSecret(input.secretFile)
  if (value !== undefined && isValidSecret(value)) return { kind: 'keep', message: `keeping ${SECRET_FILE}` }
  return {
    kind: 'invalid',
    message:
      `${SECRET_FILE} holds no valid ${SECRET_KEY} (base64 of 32 bytes): left as it is. ` +
      'Deleting it makes a new secret, and every AI key saved on Settings > AI becomes unreadable.',
  }
}
