import { Button, IconButton } from '@otticina/ui'
import { CheckCheck, CheckLine } from 'lucide-react'
import { formatPublishedAt } from '../formatPublishedAt.js'
import styles from './ArticleList.module.css'
import type { Article } from '../types.js'

type Props = {
  title: string
  markAllRead: () => void
  markThroughSelected: () => void
  readUpdatesPending: boolean
  articles: Article[]
  selectedId: number | null
  setSelected: (article: Article) => void
  changeRead: (article: Article, isRead: boolean) => void
  next: number | null
  loadMore: (before: number) => void
}

function excerpt(content: string) {
  const template = document.createElement('template')
  template.innerHTML = content
  return (template.content.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export function ArticleList(props: Props) {
  const {
    title,
    articles,
    selectedId,
    setSelected,
    changeRead,
    next,
    loadMore,
    markAllRead,
    markThroughSelected,
    readUpdatesPending,
  } = props
  return (
    <section className={styles.root}>
      <header className={styles.header}>
        <h2>{title}</h2>
        <div className={styles.actions}>
          <IconButton
            icon={CheckLine}
            size="sm"
            aria-label="選択中の記事まで既読にする"
            data-tooltip="選択中の記事まで既読にする"
            onClick={markThroughSelected}
            disabled={selectedId === null || readUpdatesPending}
          />
          <IconButton
            icon={CheckCheck}
            size="sm"
            aria-label="一覧の記事をすべて既読にする"
            data-tooltip="すべて既読にする"
            onClick={markAllRead}
            disabled={readUpdatesPending}
          />
        </div>
      </header>
      <ul className={styles.list}>
        {articles.map((a) => (
          <li key={a.id} className={styles.item}>
            <button
              type="button"
              className={styles.article}
              aria-pressed={a.id === selectedId}
              onClick={() => {
                setSelected(a)
                if (!a.is_read) void changeRead(a, true)
              }}
            >
              <span className={styles.markSlot} aria-hidden="true">
                {!a.is_read && <span className={styles.unreadMark} />}
              </span>
              <span className={styles.details}>
                {!a.is_read && <span className={styles.visuallyHidden}>未読</span>}
                <span className={styles.meta}>
                  <span className={styles.feedTitle}>{a.feed_title}</span>
                  <span className={styles.date}>{formatPublishedAt(a.published_at)}</span>
                </span>
                <span className={styles.title}>{a.title}</span>
                <span className={styles.excerpt}>{excerpt(a.content)}</span>
              </span>
            </button>
          </li>
        ))}
        {next && (
          <li className={styles.item}>
            <Button onClick={() => loadMore(next)}>さらに表示</Button>
          </li>
        )}
      </ul>
    </section>
  )
}
