import type { FastifyInstance } from 'fastify'

const accessLifetimeSeconds = 15 * 60 // 15mins
const refreshLifetimeSeconds = 30 * 24 * 60 * 60 // 30days
const now = () => Math.floor(Date.now() / 1000)
type TokenType = 'access' | 'refresh'

export function createTokenUseCases(app: FastifyInstance) {
  function issue(type: TokenType, lifetime: number) {
    const session = app.createSecureSession({ tokenType: type, tokenExpiresAt: now() + lifetime })
    return Buffer.from(app.encodeSecureSession(session)).toString('base64url')
  }

  function validate(token: string, type: TokenType) {
    if (token.length < 1 || 4096 < token.length || !/^[A-Za-z0-9_-]+$/.test(token)) return false
    const encoded = Buffer.from(token, 'base64url').toString('utf8')
    const session = app.decodeSecureSession(encoded)
    if (!session || session.get('tokenType') !== type) return false
    const expiresAt = session.get('tokenExpiresAt')
    return typeof expiresAt === 'number' && Number.isSafeInteger(expiresAt) && now() < expiresAt
  }

  return {
    issueTokens() {
      return {
        accessToken: issue('access', accessLifetimeSeconds),
        refreshToken: issue('refresh', refreshLifetimeSeconds),
        expiresIn: accessLifetimeSeconds,
        refreshExpiresIn: refreshLifetimeSeconds,
      }
    },
    refreshTokens(refreshToken: string) {
      if (!validate(refreshToken, 'refresh')) return undefined
      return {
        accessToken: issue('access', accessLifetimeSeconds),
        expiresIn: accessLifetimeSeconds,
      }
    },
    renewRefreshToken(refreshToken: string) {
      if (!validate(refreshToken, 'refresh')) return undefined
      return {
        refreshToken: issue('refresh', refreshLifetimeSeconds),
        refreshExpiresIn: refreshLifetimeSeconds,
      }
    },
    isValidAccessToken(token: string) {
      return validate(token, 'access')
    },
  }
}
