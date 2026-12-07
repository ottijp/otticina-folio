import styles from './FeedSidebar.module.css'
import type { Feed, FeedCategory } from '../types.js'

type Props = {
  feeds: Feed[]
  categories: FeedCategory[]
  feedId: string
  categoryId: string
  selectFeed: (value: string) => void
  selectCategory: (value: string) => void
}
export function FeedSidebar({
  feeds,
  categories,
  feedId,
  categoryId,
  selectFeed,
  selectCategory,
}: Props) {
  const visibleFeeds = feeds.filter((feed) => 0 < feed.unreadCount)
  const totalCount = feeds.reduce((sum, feed) => sum + feed.unreadCount, 0)
  return (
    <aside className={styles.sidebar}>
      <button
        type="button"
        className={styles.feed}
        aria-pressed={!feedId && !categoryId}
        onClick={() => selectFeed('')}
      >
        <span className={styles.name}>All</span>
        <span className={styles.count} aria-label={`${totalCount}件`}>
          {totalCount}
        </span>
      </button>
      <section className={styles.feedGroup}>
        <h3>カテゴリ</h3>
        <ul>
          {categories
            .filter((category) =>
              visibleFeeds.some((feed) => feed.categoryIds.includes(category.id)),
            )
            .map((category) => {
              const count = visibleFeeds
                .filter((feed) => feed.categoryIds.includes(category.id))
                .reduce((sum, feed) => sum + feed.unreadCount, 0)
              return (
                <li key={category.id}>
                  <button
                    type="button"
                    className={styles.feed}
                    aria-pressed={categoryId === String(category.id)}
                    onClick={() => selectCategory(String(category.id))}
                  >
                    <span className={styles.name}>{category.name}</span>
                    <span className={styles.count} aria-label={`${count}件`}>
                      {count}
                    </span>
                  </button>
                </li>
              )
            })}
        </ul>
      </section>
      <section className={styles.feedGroup}>
        <h3>フィード</h3>
        <ul className={styles.list}>
          {visibleFeeds.map((feed) => (
            <li key={feed.id}>
              <button
                type="button"
                className={styles.feed}
                aria-pressed={feedId === String(feed.id)}
                onClick={() => selectFeed(String(feed.id))}
              >
                <span className={styles.name}>{feed.title}</span>
                <span className={styles.count} aria-label={`${feed.unreadCount}件`}>
                  {feed.unreadCount}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  )
}
