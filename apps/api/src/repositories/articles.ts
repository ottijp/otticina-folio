import type { Kysely } from 'kysely'
import type { DatabaseSchema } from '#app/query.js'

export type ArticleFilters = {
  after?: number
  feedId?: number
  categoryId?: number
  unread: boolean
  limit: number
}
export type ReadUpdate = { id: number; isRead: boolean; version: number }
type ReadState = { isRead: boolean; version: number }

export function createArticleRepository(query: Kysely<DatabaseSchema>) {
  return {
    markAllRead: async ({ feedId, categoryId }: { feedId?: number; categoryId?: number }) => {
      let statement = query
        .updateTable('articles')
        .set((eb) => ({ is_read: 1, read_version: eb('read_version', '+', 1) }))
        .where('is_read', '=', 0)
      if (feedId !== undefined) statement = statement.where('feed_id', '=', feedId)
      if (categoryId !== undefined) {
        statement = statement.where((eb) =>
          eb.exists(
            eb
              .selectFrom('feed_category_assignments as fc')
              .select('fc.feed_id')
              .whereRef('fc.feed_id', '=', 'articles.feed_id')
              .where('fc.feed_category_id', '=', categoryId),
          ),
        )
      }
      return statement.returning(['id', 'read_version']).execute()
    },
    list: async ({ after, feedId, categoryId, unread, limit }: ArticleFilters) => {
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
        .limit(limit)
      // フィード内の記事は一般に新しい順で，その順にIDが付くと仮定する
      statement = statement
        .orderBy(
          (eb) => eb.fn<number>('julianday', [eb.fn.coalesce('a.published_at', 'a.created_at')]),
          'asc',
        )
        .orderBy('a.id', 'desc')
      if (after !== undefined) {
        // afterに一致する記事を検索
        const cursor = await query
          .selectFrom('articles')
          .select((eb) =>
            eb.fn<number>('julianday', [eb.fn.coalesce('published_at', 'created_at')]).as('date'),
          )
          .where('id', '=', after)
          .executeTakeFirst()
        if (!cursor) return []
        // afterに一致する記事の次以降を検索
        statement = statement.where((eb) =>
          eb.or([
            eb(
              eb.val(cursor.date),
              '<',
              eb.fn<number>('julianday', [eb.fn.coalesce('a.published_at', 'a.created_at')]),
            ),
            eb.and([
              eb(
                eb.fn<number>('julianday', [eb.fn.coalesce('a.published_at', 'a.created_at')]),
                '=',
                cursor.date,
              ),
              eb(eb.ref('a.id'), '<', eb.val(after)),
            ]),
          ]),
        )
      }
      if (feedId !== undefined) statement = statement.where('a.feed_id', '=', feedId)
      if (categoryId !== undefined) {
        statement = statement.where((eb) =>
          eb.exists(
            eb
              .selectFrom('feed_category_assignments as fc')
              .select('fc.feed_id')
              .whereRef('fc.feed_id', '=', 'a.feed_id')
              .where('fc.feed_category_id', '=', categoryId),
          ),
        )
      }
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
