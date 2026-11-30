import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const WORKER_ORIGIN = 'http://127.0.0.1:8788'

export default defineConfig(({ command, mode }) => ({
  // The Cloudflare plugin builds and validates the Worker bundle. During local
  // development the client talks to `wrangler dev` through a same-origin proxy,
  // which avoids the plugin's dev handshake failing on IPv4/IPv6 localhost
  // mismatches (common on Windows).
  plugins: [react(), ...(command === 'build' && mode !== 'vercel' ? [cloudflare()] : [])],
  build: mode === 'vercel' ? { outDir: 'dist/client' } : undefined,
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': { target: WORKER_ORIGIN, ws: false },
      '/auth': { target: WORKER_ORIGIN, ws: false },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4174,
  },
}))
