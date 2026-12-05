import { createHash } from 'node:crypto'
import { parseFeed as parseWithFeedsmith } from 'feedsmith'
import sanitizeHtml from 'sanitize-html'

export type FeedArticle = {
  externalId: string
  title: string
  url: string | null
  content: string
  publishedAt: string | null
}
export type ParsedFeed = { title: string; siteUrl: string | null; articles: FeedArticle[] }

type ArticleInput = { id?: string; title?: string; url?: string; content?: string; date?: string }

function article(input: ArticleInput): FeedArticle {
  const date = Date.parse(input.date ?? '')
  return {
    // ID, URL, 記事内容のハッシュ の優先順で記事を識別するIDを決定する
    externalId:
      input.id || input.url || createHash('sha256').update(JSON.stringify(input)).digest('hex'),
    title: input.title || '(Untitled)',
    url: input.url || null,
    content: sanitizeHtml(input.content ?? '', {
      allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img']),
      allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'title'] },
      allowedSchemes: ['https'],
    }),
    publishedAt: Number.isNaN(date) ? null : new Date(date).toISOString(),
  }
}

export function parseFeed(xml: string): ParsedFeed {
  const parsed = parseWithFeedsmith(xml)
  let title: string | undefined
  let siteUrl: string | undefined
  let entries: ArticleInput[]
  switch (parsed.format) {
    case 'rss':
      title = parsed.feed.title
      siteUrl = parsed.feed.link
      entries = (parsed.feed.items ?? []).map((item) => ({
        id: item.guid?.value,
        title: item.title,
        url: item.link,
        content: item.content?.encoded ?? item.description,
        date: item.pubDate ?? item.dc?.dates?.[0],
      }))
      break
    case 'rdf':
      title = parsed.feed.title
      siteUrl = parsed.feed.link
      entries = (parsed.feed.items ?? []).map((item) => ({
        id: item.rdf?.about,
        title: item.title,
        url: item.link,
        content: item.content?.encoded ?? item.description,
        date: item.dc?.dates?.[0],
      }))
      break
    case 'atom':
      title = parsed.feed.title?.value
      siteUrl = parsed.feed.links?.find((link) => !link.rel || link.rel === 'alternate')?.href
      entries = (parsed.feed.entries ?? []).map((entry) => ({
        id: entry.id,
        title: entry.title?.value,
        url: entry.links?.find((link) => !link.rel || link.rel === 'alternate')?.href,
        content: entry.content?.value ?? entry.summary?.value,
        date: entry.published ?? entry.updated ?? entry.dc?.dates?.[0],
      }))
      break
    default:
      throw new Error('Unsupported feed')
  }
  return {
    title: title ?? '',
    siteUrl: siteUrl || null,
    articles: entries.map(article),
  }
}
