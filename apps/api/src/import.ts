import { readFileSync } from 'node:fs'
import { openDb } from '#app/db.js'
import { DefaultConfig } from '#app/config.js'
import { createQuery } from '#app/query.js'
import { createFeedRepository } from '#app/repositories/feeds.js'
import { createFeedImportUseCases } from '#app/use-cases/feed-import.js'
import { logger } from '#app/logger.js'

const path = process.argv[2]
if (!path) throw new Error('Usage: npm run dev:import -- path/to/feeds.opml')
const config = new DefaultConfig()
const db = openDb(config.databasePath)
try {
  const importer = createFeedImportUseCases(createFeedRepository(createQuery(db)))
  logger.info(`${await importer.importOpml(readFileSync(path, 'utf8'))} feeds processed`)
} finally {
  db.close()
}
