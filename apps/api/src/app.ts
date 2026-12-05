import Fastify from 'fastify'
import autoload from '@fastify/autoload'
import sensible from '@fastify/sensible'
import { fileURLToPath } from 'node:url'
import type { Db } from '#app/db.js'
import type { Config } from '#app/config.js'
import auth from '#app/auth.js'
import { logger } from '#app/logger.js'
import { createTokenUseCases } from '#app/use-cases/tokens.js'
import { createQuery } from '#app/query.js'

declare module 'fastify' {
  interface FastifyInstance {
    db: Db
    kysely: ReturnType<typeof createQuery>
    config: Config
    tokens: ReturnType<typeof createTokenUseCases>
  }
}

type Options = { db: Db; config: Config }

export function createApp({ db, config }: Options) {
  const app = Fastify({
    bodyLimit: 262144,
    ajv: { customOptions: { coerceTypes: false } },
  })
  app.decorate('db', db)
  app.decorate('kysely', createQuery(db))
  app.decorate('config', config)
  app.decorate('tokens', createTokenUseCases(app))
  app.register(sensible)

  // append cache control header
  app.addHook('onRequest', (request, reply, done) => {
    reply.header('Cache-Control', 'no-store')
    done()
  })

  // allow OPTIONS
  app.addHook('onRequest', (request, reply, done) => {
    if (request.method === 'OPTIONS') {
      reply.code(204).send()
      return
    }
    done()
  })

  // authentication
  app.register(auth)

  // error handling
  app.setErrorHandler((error, _request, reply) => {
    if (error !== null && typeof error === 'object' && 'validation' in error && error.validation) {
      const message =
        'validationContext' in error && error.validationContext === 'body'
          ? 'Invalid request body'
          : 'Bad request'
      return reply.code(400).send({ error: message })
    }
    const statusCode =
      error !== null && typeof error === 'object' && 'statusCode' in error
        ? error.statusCode
        : undefined
    switch (statusCode) {
      case 400:
        return reply.code(400).send({ error: 'Bad request' })
      case 401:
        return reply.code(401).send({ error: 'Unauthorized' })
      case 403:
        return reply.code(403).send({ error: 'Forbidden' })
      case 404:
        return reply.code(404).send({ error: 'Not found' })
      case 409:
        return reply.code(409).send({ error: 'Conflict' })
      case 413:
        return reply.code(413).send({ error: 'Body too large' })
      case 415:
        return reply.code(415).send({ error: 'Unsupported media type' })
      default:
        logger.error(error)
        return reply.code(500).send({ error: 'Internal server error' })
    }
  })
  app.setNotFoundHandler((_request, reply) => reply.send(app.httpErrors.notFound()))

  // register routes
  app.register(autoload, {
    dir: fileURLToPath(new URL('./routes/', import.meta.url)),
    dirNameRoutePrefix: false,
  })

  return app
}
