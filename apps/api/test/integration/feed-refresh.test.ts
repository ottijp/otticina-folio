import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../../src/db.js'
import { createQuery } from '../../src/query.js'
import { createFeedRepository } from '../../src/repositories/feeds.js'
import { createFeedRefreshUseCases } from '../../src/use-cases/feed-refresh.js'
import { runFeedWorker } from '../../src/worker-loop.js'

const rss =
  '<rss><channel><title>Updated feed</title><item><guid>a</guid><title>Article</title></item></channel></rss>'

test('並列取得したフィードの記事を共有接続に保存できる', { timeout: 3000 }, async () => {
  // GIVEN
  const db = openDb(':memory:')
  const repository = createFeedRepository(createQuery(db))
  const controller = new AbortController()
  const allFetchesStarted = Promise.withResolvers<void>()
  const feedCount = 6
  let started = 0
  let completed = 0
  const errors: unknown[] = []
  try {
    for (let id = 1; id <= feedCount; id++) {
      await repository.add(`https://example.com/${id}`)
    }
    const usecase = createFeedRefreshUseCases(repository, async () => {
      started++
      if (started === feedCount) allFetchesStarted.resolve()
      // すべてのワーカが開始してからfetchが応答を返す
      await allFetchesStarted.promise
      return new Response(rss)
    })

    // WHEN
    await runFeedWorker(
      {
        listFeeds: usecase.listFeeds,
        refresh: async (feed, signal) => {
          await usecase.refresh(feed, signal)
          completed++
          if (completed === feedCount) controller.abort()
        },
      },
      60_000,
      controller.signal,
      { error: (error) => errors.push(error) },
    )

    // THEN
    assert.deepEqual(errors, [])
    assert.deepEqual(db.prepare('SELECT count(*) AS count FROM articles').get(), {
      count: feedCount,
    })
    assert.deepEqual(
      db.prepare('SELECT count(*) AS count FROM feeds WHERE last_error IS NOT NULL').get(),
      { count: 0 },
    )
  } finally {
    controller.abort()
    db.close()
  }
})
