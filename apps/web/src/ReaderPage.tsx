import { useState } from 'react'
import { useArticles } from './useArticles.js'
import { useFeeds } from './useFeeds.js'
import type { createApiClient } from './api.js'
import { FeedSidebar } from './components/FeedSidebar.js'
import { ArticleList } from './components/ArticleList.js'
import { ArticleReader } from './components/ArticleReader.js'
import { ResizeHandle } from './components/ResizeHandle.js'
import styles from './ReaderPage.module.css'

export function ReaderPage({ api }: { api: ReturnType<typeof createApiClient> }) {
  const [sidebarWidth, setSidebarWidth] = useState(240)
  const [articleListWidth, setArticleListWidth] = useState(400)
  const [error, setError] = useState('')
  const { feeds, categories, loadFeeds } = useFeeds(api, setError)
  const {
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
  } = useArticles(api, loadFeeds, setError)
  return (
    <div className={styles.root}>
      {error && (
        <div role="alert" className={styles.error}>
          {error}
        </div>
      )}
      <main
        className={styles.main}
        style={{ gridTemplateColumns: `${sidebarWidth}px ${articleListWidth}px minmax(0, 1fr)` }}
      >
        <div className={styles.sidebarPane}>
          <FeedSidebar
            {...{ feeds, categories, feedId, categoryId }}
            selectFeed={(id) => {
              setFeedId(id)
              setCategoryId('')
              setSelected(null)
            }}
            selectCategory={(id) => {
              setCategoryId(id)
              setFeedId('')
              setSelected(null)
            }}
          />
          <ResizeHandle
            label="Width of feed list"
            width={sidebarWidth}
            setWidth={setSidebarWidth}
            min={160}
            max={600}
          />
        </div>
        <div className={styles.sidebarPane}>
          <ArticleList
            markThroughSelected={markThroughSelected}
            markAllRead={markAllRead}
            readUpdatesPending={readUpdatesPending}
            selectedId={selected?.id ?? null}
            key={`${feedId}:${categoryId}`}
            title={
              feedId
                ? (feeds.find((feed) => String(feed.id) === feedId)?.title ?? 'Articles')
                : categoryId
                  ? (categories.find((category) => String(category.id) === categoryId)?.name ??
                    'Articles')
                  : 'All'
            }
            {...{ articles, setSelected, changeRead, next }}
            loadMore={(before) => loadArticles(before).catch((e) => setError(e.message))}
          />
          <ResizeHandle
            label="Width of article list"
            width={articleListWidth}
            setWidth={setArticleListWidth}
            min={240}
            max={800}
          />
        </div>
        <ArticleReader
          key={selected?.id ?? 'empty'}
          {...{ selected, readUpdatesPending, changeRead }}
        />
      </main>
    </div>
  )
}
