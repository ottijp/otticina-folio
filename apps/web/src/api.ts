import type { FeedList, Page } from './types.js'

type ReadUpdate = { id: number; isRead: boolean; version: number }
type ReadUpdateResult =
  | { id: number; status: 'not_found' }
  | { id: number; status: 'ok' | 'conflict'; isRead: boolean; version: number }
type ArticleFilters = {
  limit: number
  feedId: string
  categoryId: string
  before?: number
}

export function createApiClient(onUnauthorized: () => void = () => {}) {
  let csrfToken = ''
  // 最新のリクエストを識別するカウンタ
  let sessionGeneration = 0

  async function request<T>(
    path: string,
    options: RequestInit = {},
    notifyUnauthorized = true,
  ): Promise<T> {
    const generation = sessionGeneration
    const response = await fetch(path, {
      ...options,
      headers: {
        ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
    if (response.status === 401 && notifyUnauthorized && generation === sessionGeneration) {
      csrfToken = ''
      onUnauthorized()
    }
    const data = await response.json()
    if (!response.ok) {
      throw Object.assign(new Error(data.error ?? `HTTP ${response.status}`), {
        status: response.status,
        data,
      })
    }
    return data
  }

  async function refreshCsrfToken() {
    const result = await request<{ csrfToken: string }>('/api/csrf')
    csrfToken = result.csrfToken
  }

  return {
    async checkSession() {
      await refreshCsrfToken()
      await request('/api/session')
    },
    async login(loginSecret: string) {
      if (!csrfToken) await refreshCsrfToken()
      const result = await request<{ csrfToken: string }>(
        '/api/session',
        {
          method: 'POST',
          body: JSON.stringify({ loginSecret }),
        },
        false,
      )
      sessionGeneration++
      csrfToken = result.csrfToken
    },
    async logout() {
      await request('/api/session', { method: 'DELETE' })
      sessionGeneration++
      csrfToken = ''
    },
    listFeeds() {
      return request<FeedList>('/api/feeds')
    },
    addFeed(url: string) {
      return request('/api/feeds', { method: 'POST', body: JSON.stringify({ url }) })
    },
    removeFeed(id: number) {
      return request(`/api/feeds/${id}`, { method: 'DELETE' })
    },
    listArticles({ limit, feedId, categoryId, before }: ArticleFilters) {
      const query = new URLSearchParams({ limit: String(limit), unread: 'true' })
      const allArticles = !feedId && !categoryId
      if (allArticles) query.set('order', 'asc')
      if (feedId) query.set('feedId', feedId)
      if (categoryId) query.set('categoryId', categoryId)
      if (before) query.set(allArticles ? 'after' : 'before', String(before))
      return request<Page>(`/api/articles?${query}`)
    },
    async updateRead(update: ReadUpdate) {
      const result = await request<{ results: ReadUpdateResult[] }>('/api/articles/read', {
        method: 'PUT',
        body: JSON.stringify({ updates: [update] }),
      })
      return result.results[0]
    },
    async updateReadBatch(updates: ReadUpdate[]) {
      return request<{ results: ReadUpdateResult[] }>('/api/articles/read', {
        method: 'PUT',
        body: JSON.stringify({ updates }),
      })
    },
    async markAllRead(feedId: string, categoryId: string) {
      return request<{ updated: { id: number; read_version: number }[] }>(
        '/api/articles/mark-read',
        {
          method: 'POST',
          body: JSON.stringify({
            ...(feedId && { feedId: Number(feedId) }),
            ...(categoryId && { categoryId: Number(categoryId) }),
          }),
        },
      )
    },
  }
}
