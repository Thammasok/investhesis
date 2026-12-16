// `pnpm db:start` recovery (CASH-R2). On 2026-12-16 a half-stopped local stack (a leftover supabase_analytics container,
// no database container) made `supabase start` fail with a container name conflict, and 1,141 API tests then failed
// with ECONNREFUSED. A start that fails is followed by one `supabase stop` of this project and one more start; a second
// failure is the caller's to report. `stop` only removes this project's containers (the CLI filters by project id).

export function startWithRecovery(start: () => void, stop: () => void, log: (line: string) => void): void {
  try {
    start()
  } catch {
    log('db:start: supabase start failed; stopping this project\'s stack and starting once more')
    stop()
    start()
  }
}
