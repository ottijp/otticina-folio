import type {
  createArticleRepository,
  ArticleFilters,
  ReadUpdate,
} from '#app/repositories/articles.js'

type ReadUpdateResult =
  | { id: number; status: 'not_found' }
  | { id: number; status: 'ok' | 'conflict'; isRead: boolean; version: number }

export function createArticleUseCases(repository: ReturnType<typeof createArticleRepository>) {
  return {
    markAllRead: repository.markAllRead,

    list: async (filters: ArticleFilters) => {
      return { items: await repository.list(filters) }
    },

    setReadBatch: async (updates: ReadUpdate[]) => {
      const states = await repository.setReadBatch(updates)
      return updates.map<ReadUpdateResult>(({ id, isRead }, index) => {
        const state = states[index]
        if (!state) return { id, status: 'not_found' }
        return {
          id,
          status: state.isRead === isRead ? 'ok' : 'conflict',
          isRead: state.isRead,
          version: state.version,
        }
      })
    },
  }
}
