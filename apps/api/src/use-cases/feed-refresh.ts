import type { createFeedRepository } from '#app/repositories/feeds.js'
import { parseFeed } from '#app/parsers/feed.js'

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
        const body = await response.text()
        if (10_000_000 < body.length) throw new Error('Feed too large')
        await repository.saveFetchedFeed(feed.id, parseFeed(body), new Date().toISOString())
      } catch (error) {
        if (signal?.aborted) return
        await repository.recordFetchFailure(feed.id, String(error), new Date().toISOString())
      }
    },
  }
}
