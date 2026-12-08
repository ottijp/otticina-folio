import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { Article } from './types.js'
import type { createApiClient } from './api.js'

const pageSize = 100
const bulkRead = Symbol('bulkRead')
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error))

export function useArticles(
  api: ReturnType<typeof createApiClient>,
  loadFeeds: () => Promise<void>,
  setError: Dispatch<SetStateAction<string>>,
) {
  const [articles, setArticles] = useState<Article[]>([])
  const [next, setNext] = useState<number | null>(null)
  const [feedId, setFeedId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const currentScope = useRef({ feedId, categoryId })
  currentScope.current = { feedId, categoryId }
  const requestId = useRef(0)
  const [selected, setSelected] = useState<Article | null>(null)
  const pendingReadUpdates = useRef(new Set<number | symbol>())
  const [readUpdatesPending, setReadUpdatesPending] = useState(false)
  const loadArticles = useCallback(
    async (after?: number) => {
      if (
        currentScope.current.feedId !== feedId ||
        currentScope.current.categoryId !== categoryId
      ) {
        return
      }
      const request = ++requestId.current
      const page = await api.listArticles({
        limit: pageSize,
        feedId,
        categoryId,
        after,
      })
      if (
        request !== requestId.current ||
        currentScope.current.feedId !== feedId ||
        currentScope.current.categoryId !== categoryId
      ) {
        return
      }
      setArticles((old) => (after !== undefined ? [...old, ...page.items] : page.items))
      setNext(page.items.length === pageSize ? (page.items.at(-1)?.id ?? null) : null)
    },
    [api, feedId, categoryId],
  )
  useEffect(() => {
    setArticles([])
    setNext(null)
    loadArticles().catch((error: unknown) => setError(errorMessage(error)))
    return () => {
      requestId.current++
    }
  }, [loadArticles, setError])
  async function changeRead(a: Article, isRead: boolean) {
    if (pendingReadUpdates.current.has(a.id)) return
    pendingReadUpdates.current.add(a.id)
    setReadUpdatesPending(true)
    try {
      const result = await api.updateRead({ id: a.id, isRead, version: a.read_version })
      if (result.status === 'not_found') {
        setError(`Article "${a.title}" (${a.id}) not found. Reload the list.`)
        return
      }
      const updated = { ...a, is_read: result.isRead, read_version: result.version }
      setSelected((current) =>
        current?.id === a.id && current.read_version <= updated.read_version ? updated : current,
      )
      setArticles((old) =>
        old.map((item) =>
          item.id === a.id && item.read_version <= updated.read_version ? updated : item,
        ),
      )
      await loadFeeds()
      if (result.status === 'conflict') {
        setError(
          '別の端末で既読状態が変更されました．最新の状態を確認して，もう一度操作してください．',
        )
      }
    } catch (e: unknown) {
      setError(errorMessage(e))
    } finally {
      pendingReadUpdates.current.delete(a.id)
      setReadUpdatesPending(0 < pendingReadUpdates.current.size)
    }
  }

  /** 選択中の記事以前のものを既読にする */
  async function markThroughSelected() {
    if (!selected || 0 < pendingReadUpdates.current.size) return
    const index = articles.findIndex((article) => article.id === selected.id)
    if (index < 0) return
    const targets = articles.slice(0, index + 1).filter((article) => !article.is_read)
    if (targets.length === 0) return
    for (const article of targets) pendingReadUpdates.current.add(article.id)
    setReadUpdatesPending(true)
    // 更新に失敗したリクエストがあるかどうか
    let failed = false
    try {
      for (let offset = 0; offset < targets.length; offset += 1000) {
        const updates = targets
          .slice(offset, offset + 1000)
          .map((article) => ({ id: article.id, isRead: true, version: article.read_version }))
        const { results } = await api.updateReadBatch(updates)
        if (results.some((result) => result.status !== 'ok')) failed = true
        // アップデート後の最新情報
        const states = new Map(
          results
            .filter((result) => result.status !== 'not_found')
            .map((result) => [result.id, result]),
        )
        // 記事リストと選択中記事を最新情報に更新する
        const update = (article: Article) => {
          const state = states.get(article.id)
          return state && article.read_version <= state.version
            ? { ...article, is_read: state.isRead, read_version: state.version }
            : article
        }
        setArticles((current) => current.map(update))
        setSelected((current) => (current ? update(current) : null))
      }
      if (failed) setError('一部の記事を既読にできませんでした．一覧を更新してください．')
    } catch (error: unknown) {
      setError(errorMessage(error))
    } finally {
      for (const article of targets) pendingReadUpdates.current.delete(article.id)
      setReadUpdatesPending(0 < pendingReadUpdates.current.size)
      try {
        await loadFeeds()
      } catch (error: unknown) {
        setError(errorMessage(error))
      }
    }
  }

  /** 読み込み済みの全記事を既読にする */
  async function markAllRead() {
    if (0 < pendingReadUpdates.current.size) return
    pendingReadUpdates.current.add(bulkRead)
    setReadUpdatesPending(true)
    try {
      const result = await api.markAllRead(feedId, categoryId)
      const versions = new Map(result.updated.map((item) => [item.id, item.read_version]))
      // 記事リストと選択中記事を最新情報に更新する
      const update = (article: Article) => {
        const version = versions.get(article.id)
        return version !== undefined && article.read_version < version
          ? { ...article, is_read: true, read_version: version }
          : article
      }
      setArticles((current) => current.map(update))
      setSelected((current) => (current ? update(current) : null))
      // カテゴリやフィードの選択を解除する
      if (
        currentScope.current.feedId === feedId &&
        currentScope.current.categoryId === categoryId
      ) {
        requestId.current++
        setNext(null)
        setFeedId('')
        setCategoryId('')
        setSelected(null)
      }
      await loadFeeds()
    } catch (error: unknown) {
      setError(errorMessage(error))
    } finally {
      pendingReadUpdates.current.delete(bulkRead)
      setReadUpdatesPending(0 < pendingReadUpdates.current.size)
    }
  }

  return {
    articles,
    next,
    feedId,
    setFeedId,
    categoryId,
    setCategoryId,
    selected,
    setSelected,
    readUpdatesPending,
    loadArticles,
    changeRead,
    markThroughSelected,
    markAllRead,
  }
}
