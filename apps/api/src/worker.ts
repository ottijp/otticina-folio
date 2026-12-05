import { openDb } from '#app/db.js'
import { DefaultConfig } from '#app/config.js'
import { createQuery } from '#app/query.js'
import { createFeedRepository } from '#app/repositories/feeds.js'
import { createFeedRefreshUseCases } from '#app/use-cases/feed-refresh.js'
import { logger } from '#app/logger.js'
import { runFeedWorker } from '#app/worker-loop.js'

async function main() {
  const config = new DefaultConfig()
  const interval = Number(process.env.FETCH_INTERVAL_SECONDS ?? 600)
  if (!Number.isFinite(interval) || interval < 30) {
    throw new Error('FETCH_INTERVAL_SECONDS must be at least 30')
  }
  const db = openDb(config.databasePath)
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
  try {
    const refresh = createFeedRefreshUseCases(createFeedRepository(createQuery(db)))
    await runFeedWorker(refresh, interval * 1000, controller.signal, logger)
  } finally {
    process.removeListener('SIGTERM', stop)
    process.removeListener('SIGINT', stop)
    db.close()
  }
}

try {
  await main()
} catch (error) {
  logger.error(error)
  process.exitCode = 1
}
