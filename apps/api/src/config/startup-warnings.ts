import type { Config } from './env.ts'

export type StartupWarning = Readonly<{ msg: string; fields: Record<string, unknown> }>

/** Lines `main.ts` logs once after the config loads. They never hold a secret value. */
export function startupWarnings(config: Pick<Config, 'env' | 'authMode' | 'mockUser' | 'aiKeySecret'>): StartupWarning[] {
  const out: StartupWarning[] = []
  if (config.authMode === 'mock') {
    out.push({ msg: 'AUTH_MODE=mock: every request runs as the env user', fields: { userId: config.mockUser?.id } })
  }
  if (config.aiKeySecret === undefined && config.env !== 'production') {
    out.push({
      msg: 'AI_KEY_SECRET is not set: the AI routes answer 503. Run the API with pnpm dev:api to make a development secret, or set AI_KEY_SECRET.',
      fields: {},
    })
  }
  return out
}
