import type { createFeedRepository } from '../src/repositories/feeds.js'

type FeedRepository = ReturnType<typeof createFeedRepository>

function unexpected(): never {
  throw new Error('Unexpected feed repository call')
}

export function createTestFeedRepository(overrides: Partial<FeedRepository> = {}): FeedRepository {
  return {
    list: unexpected,
    add: unexpected,
    remove: unexpected,
    listRefreshTargets: unexpected,
    importSubscriptions: unexpected,
    saveFetchedFeed: unexpected,
    recordFetchFailure: unexpected,
    ...overrides,
  }
}
