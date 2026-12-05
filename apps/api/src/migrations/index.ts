import { readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type Database from 'better-sqlite3'
import type { Migration } from '#app/migrations/types.js'

const require = createRequire(import.meta.url)
const directory = dirname(fileURLToPath(import.meta.url))
const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js'

function loadMigrations(): Migration[] {
  const pattern = new RegExp(`^(\\d{3})-[\\w-]+\\.${extension}$`)
  const migrations = readdirSync(directory)
    .sort()
    .flatMap((fileName) => {
      const match = pattern.exec(fileName)
      if (!match) return []
      const { migration } = require(join(directory, fileName)) as { migration?: Migration }
      if (
        !migration ||
        migration.version !== Number(match[1]) ||
        typeof migration.migrate !== 'function' ||
        migration.version < 1
      ) {
        throw new Error(`Invalid migration file: ${fileName}`)
      }
      return [migration]
    })
  if (new Set(migrations.map((item) => item.version)).size !== migrations.length) {
    throw new Error('Duplicate migration version')
  }
  return migrations
}

export function applyMigrations(database: Database.Database, migrations = loadMigrations()): void {
  const applyNext = database.transaction(() => {
    const current = database.pragma('user_version', { simple: true }) as number
    const latest = migrations.at(-1)?.version ?? 0
    if (latest < current) throw new Error(`Unsupported database version: ${current}`)
    const next = migrations.find((migration) => current < migration.version)
    if (!next) return false
    next.migrate(database)
    database.pragma(`user_version = ${next.version}`)
    return true
  })
  while (applyNext.immediate()) {
    // Recheck the database version under the lock before applying each migration.
  }
}
