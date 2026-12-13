import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const opts = { cwd: root, stdio: 'inherit' }

// No nested `pnpm` here: on Windows the standalone pnpm.exe, spawned from inside a pnpm script,
// tried to re-install the pinned pnpm and failed. Node and the local supabase bin need no pnpm.
execFileSync(process.execPath, [join(root, 'scripts', 'db-keys.mjs')], opts)
const win = process.platform === 'win32'
execFileSync(join(root, 'node_modules', '.bin', win ? 'supabase.cmd' : 'supabase'), ['start'], { ...opts, shell: win })
