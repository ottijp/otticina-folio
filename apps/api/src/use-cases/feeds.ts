import type { createFeedRepository } from '#app/repositories/feeds.js'

export function createFeedUseCases(repository: ReturnType<typeof createFeedRepository>) {
  return {
    list: () => repository.list(),

    add: async (url: string) => {
      let parsed: URL
      try {
        parsed = new URL(url)
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error()
      } catch {
        return false
      }
      await repository.add(parsed.href)
      return true
    },

    remove: (id: number) => repository.remove(id),
  }
}
