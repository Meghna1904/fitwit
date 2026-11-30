import { mkdir } from 'node:fs/promises'
import { watch } from 'node:fs'
import { join } from 'node:path'
import { Miniflare } from 'miniflare'

/**
 * Local API server on 127.0.0.1:8787.
 *
 * Wrangler's dev server requires Node's undici dispatcher, which is unavailable
 * when only Bun is installed. Miniflare exposes the same workerd runtime and
 * real D1 bindings through its programmatic API, so development still runs
 * against the production runtime rather than a mock.
 */

const root = process.cwd()
const outDir = join(root, '.wrangler', 'dev')
const outFile = join(outDir, 'worker.mjs')
const PORT = 8788
const PERSIST = join(root, '.wrangler', 'dev-state')

await mkdir(outDir, { recursive: true })

async function bundle() {
  const result = await Bun.build({
    entrypoints: [join(root, 'src', 'worker', 'index.ts')],
    outdir: outDir,
    naming: 'worker.mjs',
    target: 'bun',
    format: 'esm',
    sourcemap: 'none',
    define: { 'process.env.NODE_ENV': '"development"' },
  })
  if (!result.success) {
    for (const log of result.logs) console.error('[api] build error:', log)
    return false
  }
  return true
}

let manifest = null

async function startRuntime() {
  const contents = await Bun.file(outFile).text()
  manifest = new Miniflare({
    host: '127.0.0.1',
    port: PORT,
    resourcePersistencePath: PERSIST,
    workers: [
      {
        config: {
          name: "fitweb-api",
          compatibilityDate: '2026-11-11',
          compatibilityFlags: ['nodejs_compat'],
          manifest: {
            mainModule: 'worker.mjs',
            modules: { 'worker.mjs': { type: 'esm', contents } },
          },
          env: { DB: { type: 'd1', name: "fitweb-local" } },
        },
      },
    ],
  })
  await manifest.ready
}

async function restart() {
  if (manifest) await manifest.dispose().catch(() => {})
  const ok = await bundle()
  if (!ok) return
  try {
    await startRuntime()
    console.log(`[api] ready on http://127.0.0.1:${PORT}`)
  } catch (error) {
    console.error('[api] could not start workerd:', error)
  }
}

await restart()

let timer = null
watch(join(root, 'src', 'worker'), { recursive: true }, () => {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    console.log('[api] worker changed — reloading')
    await restart()
  }, 400)
})

process.on('SIGINT', async () => {
  await manifest?.dispose().catch(() => {})
  process.exit(0)
})

process.on('SIGTERM', async () => {
  await manifest?.dispose().catch(() => {})
  process.exit(0)
})

