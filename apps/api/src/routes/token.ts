import type { JsonSchemaToTsProvider } from '@fastify/type-provider-json-schema-to-ts'
import type { FastifyContextConfig, FastifyInstance } from 'fastify'
import { matchesLoginSecret } from '#app/auth.js'

export default async function tokenRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<JsonSchemaToTsProvider>()
  const config = { skipCommonAuth: true, csrfProtection: 'none' } satisfies FastifyContextConfig

  const loginSchema = {
    body: {
      type: 'object',
      required: ['loginSecret'],
      properties: { loginSecret: { type: 'string' } },
    },
  } as const

  const refreshSchema = {
    body: {
      type: 'object',
      required: ['refreshToken'],
      properties: { refreshToken: { type: 'string' } },
    },
  } as const

  api.post('/api/token', { config, schema: loginSchema }, async (request) => {
    if (!matchesLoginSecret(request.body.loginSecret, app.config.loginSecret)) {
      throw app.httpErrors.unauthorized()
    }
    return app.tokens.issueTokens()
  })

  api.post('/api/token/refresh', { config, schema: refreshSchema }, async (request) => {
    const result = app.tokens.refreshTokens(request.body.refreshToken)
    if (!result) throw app.httpErrors.unauthorized()
    return result
  })

  api.post('/api/token/renew', { config, schema: refreshSchema }, async (request) => {
    const result = app.tokens.renewRefreshToken(request.body.refreshToken)
    if (!result) throw app.httpErrors.unauthorized()
    return result
  })
}
