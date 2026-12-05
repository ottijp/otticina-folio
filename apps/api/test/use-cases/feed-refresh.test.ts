import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import type { ParsedFeed } from '../../src/parsers/feed.js'
import type { createFeedRepository } from '../../src/repositories/feeds.js'
import { createFeedRefreshUseCases } from '../../src/use-cases/feed-refresh.js'
import { createTestFeedRepository } from '../test-feed-repository.js'

const feed = { id: 1, url: 'https://example.com/feed' }
const rss =
  '<rss><channel><title>Example</title><item><guid>a</guid><title>Article</title></item></channel></rss>'

function createTestRepository(t: TestContext) {
  return {
    ...createTestFeedRepository(),
    listRefreshTargets: async () => [feed],
    saveFetchedFeed: t.mock.fn<
      (id: number, parsed: ParsedFeed, fetchedAt: string) => Promise<void>
    >(async () => {}),
    recordFetchFailure: t.mock.fn<ReturnType<typeof createFeedRepository>['recordFetchFailure']>(
      async () => [],
    ),
  }
}

test('取得に成功すると解析結果を保存する', async (t) => {
  const repository = createTestRepository(t)
  const fetchFeed = t.mock.fn<(url: string | URL | Request) => Promise<Response>>(
    async () => new Response(rss),
  )
  const refresh = createFeedRefreshUseCases(repository, fetchFeed)
  assert.deepEqual(await refresh.listFeeds(), [feed])
  await refresh.refresh(feed)
  assert.equal(fetchFeed.mock.callCount(), 1)
  assert.equal(fetchFeed.mock.calls[0].arguments[0], feed.url)
  assert.equal(repository.saveFetchedFeed.mock.callCount(), 1)
  const [id, parsed, fetchedAt] = repository.saveFetchedFeed.mock.calls[0].arguments
  assert.equal(id, feed.id)
  assert.equal(parsed.title, 'Example')
  assert.equal(parsed.articles[0].externalId, 'a')
  assert.ok(Number.isFinite(Date.parse(fetchedAt)))
  assert.equal(repository.recordFetchFailure.mock.callCount(), 0)
})

test('HTTPエラーを記録し，記事を保存しない', async (t) => {
  const repository = createTestRepository(t)
  const refresh = createFeedRefreshUseCases(
    repository,
    async () => new Response('', { status: 503 }),
  )
  await refresh.refresh(feed)
  assert.equal(repository.saveFetchedFeed.mock.callCount(), 0)
  assert.equal(repository.recordFetchFailure.mock.callCount(), 1)
  const [id, message, fetchedAt] = repository.recordFetchFailure.mock.calls[0].arguments
  assert.equal(id, feed.id)
  assert.equal(message, 'Error: HTTP 503')
  assert.ok(Number.isFinite(Date.parse(fetchedAt)))
})

test('取得中の終了要求を失敗として記録しない', async (t) => {
  const repository = createTestRepository(t)
  const started = Promise.withResolvers<void>()
  const controller = new AbortController()
  const refresh = createFeedRefreshUseCases(repository, async (_url, options) => {
    started.resolve()
    await new Promise<void>((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
    })
    return new Response(rss)
  })
  const running = refresh.refresh(feed, controller.signal)
  await started.promise
  controller.abort()
  await running
  assert.equal(repository.saveFetchedFeed.mock.callCount(), 0)
  assert.equal(repository.recordFetchFailure.mock.callCount(), 0)
})
