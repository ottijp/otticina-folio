import type { Migration } from '#app/migrations/types.js'

export const migration: Migration = {
  version: 1,
  migrate(database) {
    database.exec(`
      CREATE TABLE IF NOT EXISTS feed_categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS feeds (id INTEGER PRIMARY KEY, url TEXT NOT NULL UNIQUE, title TEXT NOT NULL, site_url TEXT, last_error TEXT, fetched_at TEXT);
      CREATE TABLE IF NOT EXISTS feed_category_assignments (feed_id INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE, feed_category_id INTEGER NOT NULL REFERENCES feed_categories(id) ON DELETE CASCADE, PRIMARY KEY(feed_id, feed_category_id));
      CREATE TABLE IF NOT EXISTS articles (id INTEGER PRIMARY KEY, feed_id INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE, external_id TEXT NOT NULL, title TEXT NOT NULL, url TEXT, content TEXT NOT NULL DEFAULT '', published_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, is_read INTEGER NOT NULL DEFAULT 0, read_version INTEGER NOT NULL DEFAULT 0, UNIQUE(feed_id, external_id));
      CREATE INDEX IF NOT EXISTS articles_published_order ON articles(published_at, id);
    `)
  },
}
