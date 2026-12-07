import { useCallback, useEffect, useRef, useState } from 'react'
import type { createApiClient } from './api.js'
import type { Feed, FeedCategory } from './types.js'

export function useFeeds(
  api: ReturnType<typeof createApiClient>,
  onError: (message: string) => void,
) {
  const [feeds, setFeeds] = useState<Feed[]>([])
  const feedRequestId = useRef(0)
  const [categories, setCategories] = useState<FeedCategory[]>([])
  const loadFeeds = useCallback(async () => {
    const requestId = ++feedRequestId.current
    const result = await api.listFeeds()
    if (requestId !== feedRequestId.current) return
    setFeeds(result.feeds)
    setCategories(result.categories)
  }, [api])
  useEffect(() => {
    loadFeeds().catch((error: unknown) =>
      onError(error instanceof Error ? error.message : String(error)),
    )
    return () => {
      feedRequestId.current++
    }
  }, [loadFeeds, onError])

  async function addFeed(url: string) {
    await api.addFeed(url)
    try {
      await loadFeeds()
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : String(error))
    }
  }

  async function removeFeed(feed: Feed) {
    await api.removeFeed(feed.id)
    await loadFeeds()
  }

  return { feeds, categories, loadFeeds, addFeed, removeFeed }
}
