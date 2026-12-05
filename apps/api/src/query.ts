import { Kysely, SqliteDialect } from 'kysely'
import type { Generated } from 'kysely'
import type { Db } from '#app/db.js'

export type DatabaseSchema = {
  feeds: {
    id: Generated<number>
    url: string
    title: string
    site_url: string | null
    last_error: string | null
    fetched_at: string | null
  }
  feed_categories: { id: Generated<number>; name: string }
  feed_category_assignments: { feed_id: number; feed_category_id: number }
  articles: {
    id: Generated<number>
    feed_id: number
    external_id: string
    title: string
    url: string | null
    content: Generated<string>
    published_at: string | null
    created_at: Generated<string>
    is_read: Generated<number>
    read_version: Generated<number>
  }
}

export function createQuery(db: Db) {
  return new Kysely<DatabaseSchema>({ dialect: new SqliteDialect({ database: db }) })
}
