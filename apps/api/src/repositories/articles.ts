import type { Kysely } from 'kysely'
import type { DatabaseSchema } from '#app/query.js'

export type ArticleFilters = { before?: number; feedId?: number; unread: boolean; limit: number }
export type ReadUpdate = { id: number; isRead: boolean; version: number }
type ReadState = { isRead: boolean; version: number }

export function createArticleRepository(query: Kysely<DatabaseSchema>) {
  return {
    list: async ({ before, feedId, unread, limit }: ArticleFilters) => {
      let statement = query
        .selectFrom('articles as a')
        .innerJoin('feeds as f', 'f.id', 'a.feed_id')
        .select([
          'a.id',
          'a.feed_id',
          'a.title',
          'a.url',
          'a.content',
          'a.published_at',
          'a.created_at',
          'a.is_read',
          'a.read_version',
          'f.title as feed_title',
        ])
        .orderBy('a.id', 'desc')
        .limit(limit)
      if (before !== undefined) statement = statement.where('a.id', '<', before)
      if (feedId !== undefined) statement = statement.where('a.feed_id', '=', feedId)
      if (unread) statement = statement.where('a.is_read', '=', 0)
      const rows = await statement.execute()
      return rows.map((article) => ({ ...article, is_read: Boolean(article.is_read) }))
    },
    setReadBatch: (updates: ReadUpdate[]) =>
      query.transaction().execute(async (trx) => {
        const results: (ReadState | undefined)[] = []
        for (const { id, isRead, version } of updates) {
          // Acquire the write lock before reading so concurrent writers cannot invalidate the snapshot.
          const updated = await trx
            .updateTable('articles')
            .set((eb) => ({ is_read: Number(isRead), read_version: eb('read_version', '+', 1) }))
            .where('id', '=', id)
            .where('read_version', '=', version)
            .where('is_read', '!=', Number(isRead))
            .returning(['is_read', 'read_version'])
            .executeTakeFirst()
          const article =
            updated ??
            (await trx
              .selectFrom('articles')
              .select(['is_read', 'read_version'])
              .where('id', '=', id)
              .executeTakeFirst())
          results.push(
            article
              ? { isRead: Boolean(article.is_read), version: article.read_version }
              : undefined,
          )
        }
        return results
      }),
  }
}
