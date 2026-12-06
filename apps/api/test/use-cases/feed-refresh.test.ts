import { describe, test } from 'node:test'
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

describe('listFeeds', () => {
  test('取得対象のフィードを返す', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    const usecase = createFeedRefreshUseCases(repository)

    // WHEN
    const feeds = await usecase.listFeeds()

    // THEN
    assert.deepEqual(feeds, [feed])
  })
})

describe('refresh', () => {
  test('取得に成功すると解析結果を保存する', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    const fetchFeed = t.mock.fn<(url: string | URL | Request) => Promise<Response>>(
      async () => new Response(rss),
    )
    const usecase = createFeedRefreshUseCases(repository, fetchFeed)

    // WHEN
    await usecase.refresh(feed)

    // THEN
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

  test('XML宣言の文字コードをHTTPヘッダより優先し，文字がチャンクで分割されてたShift_JISのXMLをデコードできる', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    const bytes = Buffer.concat([
      Buffer.from('<?xml version="1.0" encoding="Shift_JIS"?><rss><channel><title>'),
      // "日本語"
      Buffer.from([0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea]),
      Buffer.from('</title></channel></rss>'),
    ])
    const split = bytes.indexOf(0x93) + 1
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.subarray(0, split))
        controller.enqueue(bytes.subarray(split))
        controller.close()
      },
    })
    const usecase = createFeedRefreshUseCases(
      repository,
      async () => new Response(stream, { headers: { 'Content-Type': 'text/xml; charset=utf-8' } }),
    )

    // WHEN
    await usecase.refresh(feed)

    // THEN
    assert.equal(repository.saveFetchedFeed.mock.calls[0].arguments[1].title, '日本語')
    assert.equal(repository.recordFetchFailure.mock.callCount(), 0)
  })

  test('XML宣言に文字コードがなければHTTPヘッダのcharsetを使う', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    const bytes = Buffer.concat([
      Buffer.from('<?xml version="1.0"?><rss><channel><title>'),
      // "日本語"
      Buffer.from([0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea]),
      Buffer.from('</title></channel></rss>'),
    ])
    const usecase = createFeedRefreshUseCases(
      repository,
      async () =>
        new Response(bytes, { headers: { 'Content-Type': 'text/xml; charset="Shift_JIS"' } }),
    )

    // WHEN
    await usecase.refresh(feed)

    // THEN
    assert.equal(repository.saveFetchedFeed.mock.calls[0].arguments[1].title, '日本語')
    assert.equal(repository.recordFetchFailure.mock.callCount(), 0)
  })

  test('BOM付きUTF-16LEのXML宣言を読み取って本文をデコードする', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    const xml = '<?xml version="1.0" encoding="UTF-16"?>' + rss.replace('Example', '日本語')
    const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, 'utf16le')])
    const usecase = createFeedRefreshUseCases(repository, async () => new Response(bytes))

    // WHEN
    await usecase.refresh(feed)

    // THEN
    assert.equal(repository.saveFetchedFeed.mock.calls[0].arguments[1].title, '日本語')
    assert.equal(repository.recordFetchFailure.mock.callCount(), 0)
  })

  test('対応していない文字コードを指定されたら取得失敗として記録する', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    const usecase = createFeedRefreshUseCases(
      repository,
      async () => new Response('<?xml version="1.0" encoding="unknown-encoding"?>' + rss),
    )

    // WHEN
    await usecase.refresh(feed)

    // THEN
    assert.equal(repository.saveFetchedFeed.mock.callCount(), 0)
    assert.equal(repository.recordFetchFailure.mock.callCount(), 1)
  })

  test('HTTPエラーを記録し，記事を保存しない', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    const usecase = createFeedRefreshUseCases(
      repository,
      async () => new Response('', { status: 503 }),
    )

    // WHEN
    await usecase.refresh(feed)

    // THEN
    assert.equal(repository.saveFetchedFeed.mock.callCount(), 0)
    assert.equal(repository.recordFetchFailure.mock.callCount(), 1)
    const [id, message, fetchedAt] = repository.recordFetchFailure.mock.calls[0].arguments
    assert.equal(id, feed.id)
    assert.equal(message, 'Error: HTTP 503')
    assert.ok(Number.isFinite(Date.parse(fetchedAt)))
  })

  test('分割されたUTF-8文字を含む上限ちょうどのフィードを保存する', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    const bytes = new TextEncoder().encode(rss.replace('Example', '日本語'))
    const firstByteOfJapaneseCharacter = 0xe6
    const asciiSpace = 0x20
    // "日"の1バイト目の直後で分割する
    const split = bytes.indexOf(firstByteOfJapaneseCharacter) + 1
    // 10,000,000バイトになるように空白で埋める
    const padding = new Uint8Array(10_000_000 - bytes.length).fill(asciiSpace)
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.subarray(0, split))
        controller.enqueue(bytes.subarray(split))
        controller.enqueue(padding)
        controller.close()
      },
    })
    const usecase = createFeedRefreshUseCases(repository, async () => new Response(stream))

    // WHEN
    await usecase.refresh(feed)

    // THEN
    assert.equal(repository.saveFetchedFeed.mock.callCount(), 1)
    assert.equal(repository.saveFetchedFeed.mock.calls[0].arguments[1].title, '日本語')
    assert.equal(repository.recordFetchFailure.mock.callCount(), 0)
  })

  test('上限を超えたフィードの読み取りを中断し，失敗を記録する', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(10_000_000))
        controller.enqueue(new Uint8Array(1))
      },
      cancel() {
        cancelled = true
      },
    })
    const usecase = createFeedRefreshUseCases(repository, async () => new Response(stream))

    // WHEN
    await usecase.refresh(feed)

    // THEN
    assert.equal(cancelled, true)
    assert.equal(repository.saveFetchedFeed.mock.callCount(), 0)
    assert.equal(repository.recordFetchFailure.mock.calls[0].arguments[1], 'Error: Feed too large')
  })

  test('取得中の終了要求を失敗として記録しない', async (t) => {
    // GIVEN
    const repository = createTestRepository(t)
    const started = Promise.withResolvers<void>()
    const controller = new AbortController()
    const usecase = createFeedRefreshUseCases(repository, async (_url, options) => {
      started.resolve()
      await new Promise<void>((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => reject(new Error('aborted')), {
          once: true,
        })
      })
      return new Response(rss)
    })

    // WHEN
    const running = usecase.refresh(feed, controller.signal)
    await started.promise
    controller.abort()
    await running

    // THEN
    assert.equal(repository.saveFetchedFeed.mock.callCount(), 0)
    assert.equal(repository.recordFetchFailure.mock.callCount(), 0)
  })
})
