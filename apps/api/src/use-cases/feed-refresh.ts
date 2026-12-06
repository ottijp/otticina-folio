import type { createFeedRepository } from '#app/repositories/feeds.js'
import { parseFeed } from '#app/parsers/feed.js'

const maxFeedBytes = 10_000_000

/** 上限バイト数までレスポンスストリームから読み込む */
async function readFeedBody(response: Response): Promise<string> {
  if (!response.body) return ''

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const chunks: string[] = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (maxFeedBytes < totalBytes) throw new Error('Feed too large')
      chunks.push(decoder.decode(value, { stream: true }))
    }
    // チャンクの切れ目で残存していた不完全なデータを追加する
    chunks.push(decoder.decode())
    return chunks.join('')
  } catch (error) {
    await reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
}

export function createFeedRefreshUseCases(
  repository: ReturnType<typeof createFeedRepository>,
  fetchFeed: typeof fetch = fetch,
) {
  return {
    listFeeds: () => repository.listRefreshTargets(),

    refresh: async (feed: { id: number; url: string }, signal?: AbortSignal) => {
      if (signal?.aborted) return
      try {
        const response = await fetchFeed(feed.url, {
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
            : AbortSignal.timeout(30000),
          headers: {
            Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
          },
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const body = await readFeedBody(response)
        await repository.saveFetchedFeed(feed.id, parseFeed(body), new Date().toISOString())
      } catch (error) {
        if (signal?.aborted) return
        await repository.recordFetchFailure(feed.id, String(error), new Date().toISOString())
      }
    },
  }
}
