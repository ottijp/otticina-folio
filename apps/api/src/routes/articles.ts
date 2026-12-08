import type { JsonSchemaToTsProvider } from '@fastify/type-provider-json-schema-to-ts'
import type { FastifyInstance } from 'fastify'
import { createArticleUseCases } from '#app/use-cases/articles.js'
import { createArticleRepository } from '#app/repositories/articles.js'

const readStateSchema = {
  isRead: { type: 'boolean' },
  version: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
} as const

const readUpdateSchema = {
  type: 'object',
  required: ['id', 'isRead', 'version'],
  properties: {
    id: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    ...readStateSchema,
  },
} as const

export default async function articleRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<JsonSchemaToTsProvider>()
  const articles = createArticleUseCases(createArticleRepository(app.kysely))

  api.get(
    '/api/articles',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            after: { type: 'string', pattern: '^\\d+$' },
            feedId: { type: 'string', pattern: '^\\d+$' },
            categoryId: { type: 'string', pattern: '^\\d+$' },
            unread: { type: 'string', enum: ['true', 'false'] },
            limit: { type: 'string', pattern: '^\\d+$' },
          },
        },
      },
    },
    async (request) => {
      const { after, feedId, categoryId, unread, limit } = request.query
      const maxItems = limit === undefined ? 50 : Number(limit)
      if (!Number.isSafeInteger(maxItems) || maxItems < 1 || 500 < maxItems) {
        throw app.httpErrors.badRequest()
      }
      return articles.list({
        after: after === undefined ? undefined : Number(after),
        feedId: feedId === undefined ? undefined : Number(feedId),
        categoryId: categoryId === undefined ? undefined : Number(categoryId),
        unread: unread === 'true',
        limit: maxItems,
      })
    },
  )

  api.post(
    '/api/articles/mark-read',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            feedId: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
            categoryId: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
          },
        },
      },
    },
    async (request) => ({ updated: await articles.markAllRead(request.body) }),
  )

  api.put(
    '/api/articles/read',
    {
      schema: {
        body: {
          type: 'object',
          required: ['updates'],
          properties: {
            updates: { type: 'array', minItems: 1, maxItems: 1000, items: readUpdateSchema },
          },
        },
      },
    },
    async (request) => {
      const { updates } = request.body
      if (new Set(updates.map(({ id }) => id)).size !== updates.length)
        throw app.httpErrors.badRequest()
      return { results: await articles.setReadBatch(updates) }
    },
  )
}
