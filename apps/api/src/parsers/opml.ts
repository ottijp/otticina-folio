import { parseOpml as parseWithFeedsmith } from 'feedsmith'
import type { Opml } from 'feedsmith'

export type OpmlSubscription = { url: string; title: string; category?: string }

export function parseOpml(xml: string): OpmlSubscription[] {
  const opml = parseWithFeedsmith(xml)
  if (!opml.body) throw new Error('Invalid OPML')
  const subscriptions: OpmlSubscription[] = []
  function visit(items: Opml.Outline<string>[], category: string | undefined) {
    for (const item of items) {
      const url = item.xmlUrl
      if (url) {
        const parsed = new URL(url)
        if (!['http:', 'https:'].includes(parsed.protocol))
          throw new Error(`Invalid feed URL: ${url}`)
        subscriptions.push({ url, title: item.title || item.text || url, category })
      } else {
        // 直近の親カテゴリのみを保持する
        const name = item.title || item.text
        visit(item.outlines ?? [], name || category)
      }
    }
  }
  visit(opml.body.outlines ?? [], undefined)
  return subscriptions
}
