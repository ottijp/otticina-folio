import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { applyMigrations } from '#app/migrations/index.js'

export function openDb(path: string) {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true })
  }
  const db = new Database(path)
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    applyMigrations(db)
  } catch (error) {
    db.close()
    throw error
  }
  return db
}
export type Db = ReturnType<typeof openDb>
