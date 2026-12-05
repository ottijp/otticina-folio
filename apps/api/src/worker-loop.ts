import { setTimeout as delay } from 'node:timers/promises'
import type { createFeedRefreshUseCases } from '#app/use-cases/feed-refresh.js'
import type { logger } from '#app/logger.js'

type Refresh = ReturnType<typeof createFeedRefreshUseCases>
type ErrorLogger = Pick<typeof logger, 'error'>
const maxConcurrentFeeds = 10

export async function runFeedWorker(
  refresh: Refresh,
  intervalMs: number,
  signal: AbortSignal,
  log: ErrorLogger,
): Promise<void> {
  while (!signal.aborted) {
    try {
      const feeds = await refresh.listFeeds()
      let next = 0
      const workers = Array.from(
        { length: Math.min(maxConcurrentFeeds, feeds.length) },
        async () => {
          while (!signal.aborted) {
            const feed = feeds[next++]
            if (!feed) return
            try {
              await refresh.refresh(feed, signal)
            } catch (error) {
              log.error(new Error(`Failed to process feed ${feed.id}`, { cause: error }))
            }
          }
        },
      )
      await Promise.all(workers)
    } catch (error) {
      log.error(new Error('Failed to list feeds', { cause: error }))
    }
    if (signal.aborted) break
    try {
      await delay(intervalMs, undefined, { signal })
    } catch (error) {
      if (!signal.aborted) throw error
    }
  }
}
