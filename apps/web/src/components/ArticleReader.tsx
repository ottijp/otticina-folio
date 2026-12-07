import { Button } from '@otticina/ui'
import styles from './ArticleReader.module.css'
import type { Article } from '../types.js'

function formatPublishedAtDetail(value: string | null) {
  if (!value) return 'No published date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'No published date'

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
  }).format(date)
}

type Props = {
  selected: Article | null
  readUpdatesPending: boolean
  changeRead: (article: Article, isRead: boolean) => void
}
export function ArticleReader(props: Props) {
  const { selected, readUpdatesPending, changeRead } = props
  let title = selected && <span className={styles.title}>{selected.title}</span>
  if (selected && selected.url && /^https?:\/\//i.test(selected.url)) {
    title = (
      <a className={styles.title} href={selected.url} target="_blank" rel="noreferrer">
        {selected.title}
      </a>
    )
  }
  return (
    <article className={styles.root}>
      {selected ? (
        <>
          <header className={styles.header}>
            <div className={styles.meta}>
              <span className={styles.feedTitle}>{selected.feed_title}</span>
              {title}
              <span className={styles.date}>{formatPublishedAtDetail(selected.published_at)}</span>
            </div>
            <div className={styles.actions}>
              <Button
                disabled={!selected.is_read || readUpdatesPending}
                onClick={() => changeRead(selected, false)}
              >
                未読に戻す
              </Button>
            </div>
          </header>
          <div className={styles.content} dangerouslySetInnerHTML={{ __html: selected.content }} />
        </>
      ) : (
        <p>Select a article.</p>
      )}
    </article>
  )
}
