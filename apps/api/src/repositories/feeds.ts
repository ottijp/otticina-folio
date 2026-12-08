import type { Kysely } from 'kysely'
import type { DatabaseSchema } from '#app/query.js'
import type { OpmlSubscription } from '#app/parsers/opml.js'
import type { ParsedFeed } from '#app/parsers/feed.js'

export function createFeedRepository(query: Kysely<DatabaseSchema>) {
  const list = () =>
    query.transaction().execute(async (trx) => {
      const categories = await trx
        .selectFrom('feed_categories')
        .select(['id', 'name'])
        .orderBy('name')
        .orderBy('id')
        .execute()
      const rows = await trx
        .selectFrom('feeds as f')
        .selectAll('f')
        .select((eb) =>
          eb
            .selectFrom('articles as a')
            .select((sub) => sub.fn.count<number>('a.id').as('count'))
            .whereRef('a.feed_id', '=', 'f.id')
            .as('article_count'),
        )
        .select((eb) =>
          eb
            .selectFrom('articles as a')
            .select((sub) => sub.fn.count<number>('a.id').as('count'))
            .whereRef('a.feed_id', '=', 'f.id')
            .where('a.is_read', '=', 0)
            .as('unread_count'),
        )
        .select((eb) =>
          eb.fn
            .coalesce(
              eb
                .selectFrom('feed_category_assignments as fc')
                .select((sub) =>
                  sub.fn.agg<string>('json_group_array', ['fc.feed_category_id']).as('ids'),
                )
                .whereRef('fc.feed_id', '=', 'f.id'),
              eb.val('[]'),
            )
            .as('category_ids'),
        )
        .orderBy('f.title')
        .orderBy('f.id')
        .execute()
      const feeds = rows.map(({ category_ids, article_count, unread_count, ...feed }) => {
        const categoryIds: unknown = JSON.parse(category_ids)
        if (
          !Array.isArray(categoryIds) ||
          !categoryIds.every((value: unknown): value is number => Number.isSafeInteger(value))
        ) {
          throw new Error('Invalid feed category IDs')
        }
        return {
          ...feed,
          categoryIds,
          articleCount: Number(article_count),
          unreadCount: Number(unread_count),
        }
      })
      return { categories, feeds }
    })

  return {
    list,

    add: (url: string) =>
      query
        .insertInto('feeds')
        .values({ url, title: url })
        .onConflict((conflict) => conflict.column('url').doNothing())
        .execute(),

    remove: async (id: number) => {
      const result = await query.deleteFrom('feeds').where('id', '=', id).executeTakeFirst()
      return 0n < result.numDeletedRows
    },

    listRefreshTargets: () => query.selectFrom('feeds').select(['id', 'url']).execute(),

    importSubscriptions: (subscriptions: OpmlSubscription[]) =>
      query.transaction().execute(async (trx) => {
        for (const { url, title, category } of subscriptions) {
          await trx
            .insertInto('feeds')
            .values({ url, title })
            .onConflict((conflict) => conflict.column('url').doNothing())
            .execute()
          if (!category) continue
          const feed = await trx
            .selectFrom('feeds')
            .select('id')
            .where('url', '=', url)
            .executeTakeFirstOrThrow()
          await trx
            .insertInto('feed_categories')
            .values({ name: category })
            .onConflict((conflict) => conflict.column('name').doNothing())
            .execute()
          const savedCategory = await trx
            .selectFrom('feed_categories')
            .select('id')
            .where('name', '=', category)
            .executeTakeFirstOrThrow()
          await trx
            .insertInto('feed_category_assignments')
            .values({ feed_id: feed.id, feed_category_id: savedCategory.id })
            .onConflict((conflict) => conflict.columns(['feed_id', 'feed_category_id']).doNothing())
            .execute()
        }
      }),

    saveFetchedFeed: (feedId: number, feed: ParsedFeed, fetchedAt: string) =>
      query.transaction().execute(async (trx) => {
        const values = feed.title
          ? { title: feed.title, site_url: feed.siteUrl, fetched_at: fetchedAt, last_error: null }
          : { fetched_at: fetchedAt, last_error: null }
        const updated = await trx
          .updateTable('feeds')
          .set(values)
          .where('id', '=', feedId)
          .executeTakeFirst()
        if (updated.numUpdatedRows === 0n) return
        for (const article of feed.articles) {
          await trx
            .insertInto('articles')
            .values({
              feed_id: feedId,
              external_id: article.externalId,
              title: article.title,
              url: article.url,
              content: article.content,
              published_at: article.publishedAt,
            })
            .onConflict((conflict) =>
              conflict.columns(['feed_id', 'external_id']).doUpdateSet((eb) => ({
                title: eb.ref('excluded.title'),
                url: eb.ref('excluded.url'),
                content: eb.ref('excluded.content'),
                published_at: eb.ref('excluded.published_at'),
              })),
            )
            .execute()
        }
      }),

    recordFetchFailure: (feedId: number, message: string, fetchedAt: string) =>
      query
        .updateTable('feeds')
        .set({ fetched_at: fetchedAt, last_error: message })
        .where('id', '=', feedId)
        .execute(),
  }
}
