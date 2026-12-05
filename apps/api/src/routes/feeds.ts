import type { JsonSchemaToTsProvider } from '@fastify/type-provider-json-schema-to-ts'
import type { FastifyInstance } from 'fastify'
import { createFeedUseCases } from '#app/use-cases/feeds.js'
import { createFeedRepository } from '#app/repositories/feeds.js'

export default async function feedRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<JsonSchemaToTsProvider>()
  const feeds = createFeedUseCases(createFeedRepository(app.kysely))

  app.get('/api/feeds', async () => feeds.list())

  api.post(
    '/api/feeds',
    {
      schema: {
        body: {
          type: 'object',
          required: ['url'],
          properties: { url: { type: 'string' } },
        },
      },
    },
    async (request) => {
      if (!(await feeds.add(request.body.url))) throw app.httpErrors.badRequest()
      return { ok: true }
    },
  )

  api.delete(
    '/api/feeds/:id',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string', pattern: '^\\d+$' } },
        },
      },
    },
    async (request) => {
      const removed = await feeds.remove(Number(request.params.id))
      if (!removed) throw app.httpErrors.notFound()
      return { ok: true }
    },
  )
}
