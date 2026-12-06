import type { createFeedRepository } from '#app/repositories/feeds.js'
import { parseFeed } from '#app/parsers/feed.js'

const maxFeedBytes = 10_000_000

/** 上限バイト数までレスポンスストリームから読み込む */
async function readFeedBody(response: Response): Promise<string> {
  if (!response.body) return ''

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (maxFeedBytes < totalBytes) throw new Error('Feed too large')
      chunks.push(value)
    }
    const bytes = new Uint8Array(totalBytes)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }

    // XML宣言のASCII部分を読み取り，本文をデコードする文字コードを決める．
    const isUtf16Be = bytes[0] === 0xfe && bytes[1] === 0xff
    const isUtf16Le = bytes[0] === 0xff && bytes[1] === 0xfe
    // '<'のコードでUTF-16 BE/LEを判断する
    const isUtf16BeWithoutBom = bytes[0] === 0 && bytes[1] === 0x3c
    const isUtf16LeWithoutBom = bytes[0] === 0x3c && bytes[1] === 0
    const prefixEncoding =
      isUtf16Be || isUtf16BeWithoutBom
        ? 'utf-16be'
        : isUtf16Le || isUtf16LeWithoutBom
          ? 'utf-16le'
          : 'utf-8'
    const prefix = new TextDecoder(prefixEncoding).decode(bytes)
    // xmlのencoding属性か，それがなければレスポンスボディのContent-Typeからエンコーディングを特定する
    const declaration = /^\s*<\?xml\s+([^?]*)\?>/i.exec(prefix)?.[1]
    const xmlEncoding = /(?:^|\s)encoding\s*=\s*(["'])([^"']+)\1/i.exec(declaration ?? '')?.[2]
    const contentType = response.headers.get('content-type') ?? ''
    const charset = /(?:^|;)\s*charset\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s;]+))/i.exec(contentType)
    const encoding = xmlEncoding ?? charset?.[1] ?? charset?.[2] ?? charset?.[3] ?? 'utf-8'
    const resolvedEncoding =
      // utf-16はデフォルトはLEとして扱われるので，utf-16と定義されていて実際のデータからBEであることが判明している場合はutf-16beにする
      encoding.toLowerCase() === 'utf-16' && (isUtf16Be || isUtf16BeWithoutBom)
        ? 'utf-16be'
        : encoding
    return new TextDecoder(resolvedEncoding).decode(bytes)
  } catch (error) {
    await reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
}

export function createFeedRefreshUseCases(
  repository: ReturnType<typeof createFeedRepository>,
  fetchFeed: typeof fetch = fetch,
) {
  return {
    listFeeds: () => repository.listRefreshTargets(),

    refresh: async (feed: { id: number; url: string }, signal?: AbortSignal) => {
      if (signal?.aborted) return
      try {
        const response = await fetchFeed(feed.url, {
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
            : AbortSignal.timeout(30000),
          headers: {
            Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
          },
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const body = await readFeedBody(response)
        await repository.saveFetchedFeed(feed.id, parseFeed(body), new Date().toISOString())
      } catch (error) {
        if (signal?.aborted) return
        await repository.recordFetchFailure(feed.id, String(error), new Date().toISOString())
      }
    },
  }
}
