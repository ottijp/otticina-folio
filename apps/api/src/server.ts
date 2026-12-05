import { createApp } from '#app/app.js'
import { openDb } from '#app/db.js'
import { DefaultConfig } from '#app/config.js'
import { logger } from '#app/logger.js'

const config = new DefaultConfig()
const db = openDb(config.databasePath)
const app = createApp({ db, config })
try {
  await app.listen({
    port: config.port,
    host: config.host,
  })
  logger.info('API listening')
} catch (error) {
  logger.error(error)
  db.close()
  process.exitCode = 1
}
