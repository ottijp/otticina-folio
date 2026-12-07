export type Feed = {
  id: number
  title: string
  url: string
  site_url: string | null
  last_error: string | null
  articleCount: number
  unreadCount: number
  categoryIds: number[]
}
export type FeedCategory = { id: number; name: string }
export type FeedList = { categories: FeedCategory[]; feeds: Feed[] }
export type Article = {
  id: number
  title: string
  url: string | null
  content: string
  feed_title: string
  published_at: string | null
  is_read: boolean
  read_version: number
}
export type Page = { items: Article[] }
