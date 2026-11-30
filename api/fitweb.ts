import { attachDatabasePool } from '@vercel/functions'
import { handleAuthProxyRequest } from '@neon/auth/server'
import { isSameOriginRequest } from '@freebuff/auth'
import pg from 'pg'
import { PostgresDatabase } from '../src/vercel/postgres.js'
import { createApp } from '../src/worker/app.js'
import type { Env } from '../src/worker/auth.js'

const authBaseUrl = process.env.NEON_AUTH_BASE_URL
const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET
const origin = process.env.APP_ORIGIN
const authReady = Boolean(authBaseUrl && cookieSecret && origin)

const env: Env = {
  APP_ORIGIN: origin,
  LOCAL_PREVIEW: false,
}

if (process.env.DATABASE_URL) {
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
    // Fitweb uses int8 for millisecond timestamps and bounded aggregates.
    types: {
      getTypeParser(oid: number) {
        return oid === pg.types.builtins.INT8 ? Number : pg.types.getTypeParser(oid)
      },
    },
  })
  attachDatabasePool(pool)
  env.DB = new PostgresDatabase(pool)
}

const app = createApp()
const authRoutes: Record<string, string> = {
  'get-session': 'GET',
  'sign-in/email': 'POST',
  'sign-up/email': 'POST',
  'sign-out': 'POST',
}

function proxyAuth(request: Request, path: string) {
  return handleAuthProxyRequest({
    request,
    path,
    baseUrl: authBaseUrl!,
    cookieSecret: cookieSecret!,
    sameSite: 'lax',
  })
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const rewrittenPath = url.searchParams.get('__fitweb_path')
    if (url.pathname === '/api/fitweb' && rewrittenPath && /^\/api(?:\/|$)/.test(rewrittenPath)) {
      url.pathname = rewrittenPath
      url.searchParams.delete('__fitweb_path')
      request = new Request(url, request)
    }

    try {
      if (url.pathname.startsWith('/api/auth/')) {
        const path = url.pathname.slice('/api/auth/'.length)
        if (!Object.hasOwn(authRoutes, path) || authRoutes[path] !== request.method)
          return Response.json({ error: 'Endpoint not found.' }, { status: 404 })
        if (!authReady) return Response.json({ error: 'Sign-in setup is unavailable.' }, { status: 503 })
        if (request.method !== 'GET' && !isSameOriginRequest(request, origin!))
          return Response.json({ error: 'Cross-origin request refused.' }, { status: 403 })
        const response = await proxyAuth(request, path)
        const headers = new Headers(response.headers)
        headers.set('Cache-Control', 'private, no-store')
        return new Response(response.body, { status: response.status, headers })
      }

      if (!authReady || url.pathname === '/api/health') return app.fetch(request, env)

      let user: NonNullable<Env['MANAGED_AUTH']>['user'] = null
      let cookies: string[] = []
      const cookie = request.headers.get('cookie')
      if (cookie) {
        const sessionRequest = new Request(new URL('/api/auth/get-session', origin!), {
          headers: { cookie, Origin: origin! },
        })
        const sessionResponse = await proxyAuth(sessionRequest, 'get-session')
        const session = sessionResponse.ok ? await sessionResponse.json() : null
        if (typeof session?.user?.id === 'string' && session.user.id) {
          user = { sub: session.user.id, name: session.user.name, email: session.user.email }
        }
        cookies = sessionResponse.headers.getSetCookie()
      }
      const response = await app.fetch(request, { ...env, MANAGED_AUTH: { user } })
      for (const cookie of cookies) response.headers.append('Set-Cookie', cookie)
      return response
    } catch {
      return Response.json(
        { error: 'Sign-in setup is unavailable. Please try again later.' },
        { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
      )
    }
  },
}
