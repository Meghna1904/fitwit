import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Runs the client and the Worker together:
 *   - Vite serves the React app on 127.0.0.1:5174 and proxies /api and /auth
 *     to the Worker, keeping browser requests same-origin.
 *   - Miniflare runs the Hono Worker with a local D1 database on 127.0.0.1:8788.
 */
const root = process.cwd()
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const apiScript = fileURLToPath(new URL('./dev-api.mjs', import.meta.url))

if (!existsSync(viteBin)) {
  console.error('Dependencies are missing. Run `npm ci` first.')
  process.exit(1)
}

const bun = process.env.FREEBUFF_BUN || process.env.BUN_BINARY || process.execPath

const children = []

function run(label, args) {
  const child = spawn(bun, args, {
    cwd: root,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  const relay = (stream, target) => {
    let buffer = ''
    stream.setEncoding('utf8')
    stream.on('data', (chunk) => {
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) target.write(`[${label}] ${line}\n`)
    })
  }
  relay(child.stdout, process.stdout)
  relay(child.stderr, process.stderr)
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${label}] exited with code ${code}`)
      shutdown(code)
    }
  })
  return child
}

let shuttingDown = false
function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  for (const child of children) {
    if (!child.killed) child.kill()
  }
  setTimeout(() => process.exit(code), 120)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

run('api', [apiScript])
run('client', [viteBin, '--host', '127.0.0.1', '--port', '5174', '--strictPort'])
