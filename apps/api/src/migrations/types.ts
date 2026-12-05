import type Database from 'better-sqlite3'

export type Migration = {
  version: number
  migrate: (database: Database.Database) => void
}
