import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runFeedWorker } from '../src/worker-loop.js'

test('一覧取得失敗後に再試行し，個別の失敗後も次のフィードを処理する', async () => {
  const controller = new AbortController()
  const errors: unknown[] = []
  const processed: number[] = []
  let attempts = 0
  const refresh = {
    listFeeds: async () => {
      attempts++
      if (attempts === 1) throw new Error('database unavailable')
      return [
        { id: 1, url: 'https://example.com/1' },
        { id: 2, url: 'https://example.com/2' },
      ]
    },
    refresh: async (feed: { id: number; url: string }) => {
      processed.push(feed.id)
      if (feed.id === 1) throw new Error('write failed')
      // feed.id:2まで更新完了したらabortする（便宜的にユースケースからabortする）
      controller.abort()
    },
  }
  await runFeedWorker(refresh, 1, controller.signal, {
    error: (error) => errors.push(error),
  })
  assert.equal(attempts, 2)
  assert.deepEqual(processed, [1, 2])
  assert.equal(errors.length, 2)
  assert.match(String(errors[0]), /Failed to list feeds/)
  assert.match(String(errors[1]), /Failed to process feed 1/)
})

test('待機中の終了要求により次の巡回を待たずに停止する', async () => {
  const controller = new AbortController()
  let attempts = 0
  const refresh = {
    listFeeds: async () => {
      attempts++
      // 一覧の取得が完了したらabortする（便宜的にユースケースからabortする）
      controller.abort()
      return []
    },
    refresh: async () => {},
  }
  await runFeedWorker(refresh, 60_000, controller.signal, { error: () => {} })
  assert.equal(attempts, 1)
})

test('フィードは最大10件まで並列に取得し，完了すると次を開始する', { timeout: 2000 }, async () => {
  const controller = new AbortController()
  const feeds = Array.from({ length: 21 }, (_, index) => ({
    id: index + 1,
    url: `https://example.com/${index}`,
  }))
  let active = 0
  let maxActive = 0
  let completed = 0
  const refresh = {
    listFeeds: async () => feeds,
    refresh: async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise<void>((resolve) => setTimeout(resolve, 5))
      active--
      completed++
      // 全件更新が完了したらabortする（便宜的にユースケースからabortする）
      if (completed === feeds.length) controller.abort()
    },
  }
  await runFeedWorker(refresh, 60_000, controller.signal, {
    error: (error) => {
      throw error
    },
  })
  assert.equal(maxActive, 10)
  assert.equal(completed, feeds.length)
  assert.equal(active, 0)
})

test(
  '終了要求後は未着手のフィードを開始せず，実行中処理の完了を待つ',
  { timeout: 2000 },
  async () => {
    const controller = new AbortController()
    const feeds = Array.from({ length: 20 }, (_, index) => ({
      id: index + 1,
      url: `https://example.com/${index}`,
    }))
    const processed: number[] = []
    let completed = 0
    const refresh = {
      listFeeds: async () => feeds,
      refresh: async (feed: { id: number; url: string }) => {
        processed.push(feed.id)
        // 10件更新が完了した段階でabortする（便宜的にユースケースからabortする）
        if (processed.length === 10) controller.abort()
        completed++
      },
    }
    await runFeedWorker(refresh, 60_000, controller.signal, {
      error: (error) => {
        throw error
      },
    })
    assert.deepEqual(processed, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    assert.equal(completed, 10)
  },
)
