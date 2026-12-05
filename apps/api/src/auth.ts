import { timingSafeEqual } from 'node:crypto'
import fp from 'fastify-plugin'
import secureSession from '@fastify/secure-session'
import csrfProtection from '@fastify/csrf-protection'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'

declare module 'fastify' {
  interface FastifyContextConfig {
    skipCommonAuth?: boolean
    csrfProtection?: 'always' | 'cookie' | 'none'
  }
}
declare module '@fastify/secure-session' {
  interface SessionData {
    authenticated: boolean
    tokenType: 'access' | 'refresh'
    tokenExpiresAt: number
  }
}

const sessionLifetimeSeconds = 30 * 24 * 60 * 60 // 30days

const auth: FastifyPluginAsync = async (app) => {
  const { sessionKey, development } = app.config
  // session cookie plugin
  app.register(secureSession, {
    key: sessionKey,
    cookieName: '__Host-folio_secure_session',
    expiry: sessionLifetimeSeconds,
    cookie: {
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      maxAge: sessionLifetimeSeconds,
    },
  })

  // anti csrf plugin
  app.register(csrfProtection, {
    sessionPlugin: '@fastify/secure-session',
    getToken: (request) => {
      const token = request.headers['x-csrf-token']
      return typeof token === 'string' ? token : undefined
    },
  })

  // authentication hook
  app.addHook('onRequest', (request, reply, done) => {
    const skipCommonAuth = request.routeOptions.config.skipCommonAuth
    const bearer = request.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
    const validBearer = bearer !== undefined && app.tokens.isValidAccessToken(bearer)
    const validSession = Boolean(request.session.get('authenticated'))
    if (!skipCommonAuth && !validBearer && !validSession) {
      reply.send(app.httpErrors.unauthorized())
      return
    }
    if (requiresCsrfProtection(request, validSession, validBearer)) {
      if (!isAllowedOrigin(request.headers.origin, request.headers.host, development)) {
        reply.send(app.httpErrors.forbidden())
        return
      }
      app.csrfProtection(request, reply, done)
      return
    }
    done()
  })
}

export default fp(auth, { name: 'auth' })

function requiresCsrfProtection(
  request: FastifyRequest,
  validSession: boolean,
  validBearer: boolean,
): boolean {
  // Except non side effect methods.
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return false

  const policy = request.routeOptions.config.csrfProtection ?? 'cookie'
  if (policy === 'none') return false
  if (policy === 'always') return true

  // Prefer valid bearer tokens; otherwise protect cookie-authenticated requests.
  return validSession && !validBearer
}

export function matchesLoginSecret(input: string, expected: string) {
  const actual = Buffer.from(input)
  const secret = Buffer.from(expected)
  return actual.length === secret.length && timingSafeEqual(actual, secret)
}

function isAllowedOrigin(
  origin: string | undefined,
  host: string | undefined,
  development: boolean,
): boolean {
  if (!origin || !host) return false
  try {
    const source = new URL(origin)
    if (source.origin !== origin) return false
    if (source.protocol !== 'https:' && !(development && source.protocol === 'http:')) return false
    const target = new URL(`${source.protocol}//${host}`)
    return target.host === host && source.origin === target.origin
  } catch {
    return false
  }
}
