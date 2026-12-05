import type { JsonSchemaToTsProvider } from '@fastify/type-provider-json-schema-to-ts'
import type { FastifyInstance } from 'fastify'
import { matchesLoginSecret } from '#app/auth.js'

export default async function sessionRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<JsonSchemaToTsProvider>()

  app.get('/api/csrf', { config: { skipCommonAuth: true } }, async (_request, reply) => ({
    csrfToken: reply.generateCsrf(),
  }))

  api.post(
    '/api/session',
    {
      config: { skipCommonAuth: true, csrfProtection: 'always' },
      schema: {
        body: {
          type: 'object',
          required: ['loginSecret'],
          properties: { loginSecret: { type: 'string' } },
        },
      },
    },
    async (request, reply) => {
      if (!matchesLoginSecret(request.body.loginSecret, app.config.loginSecret)) {
        throw app.httpErrors.unauthorized()
      }
      request.session.regenerate()
      request.session.set('authenticated', true)
      return { ok: true, csrfToken: reply.generateCsrf() }
    },
  )

  app.get('/api/session', async (request) => {
    if (!request.session.get('authenticated')) {
      throw app.httpErrors.unauthorized()
    }
    return { ok: true }
  })

  app.delete('/api/session', async (request) => {
    request.session.delete()
    return { ok: true }
  })
}
