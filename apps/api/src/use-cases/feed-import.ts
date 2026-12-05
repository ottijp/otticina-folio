import type { createFeedRepository } from '#app/repositories/feeds.js'
import { parseOpml } from '#app/parsers/opml.js'

export function createFeedImportUseCases(repository: ReturnType<typeof createFeedRepository>) {
  return {
    importOpml: async (xml: string) => {
      const subscriptions = parseOpml(xml)
      await repository.importSubscriptions(subscriptions)
      return subscriptions.length
    },
  }
}
