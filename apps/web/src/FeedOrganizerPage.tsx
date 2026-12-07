import { Button, CheckBox, Dialog, DialogActions, IconButton, TextInput } from '@otticina/ui'
import { Plus, Trash } from 'lucide-react'
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { createApiClient } from './api.js'
import type { Feed } from './types.js'
import { useFeeds } from './useFeeds.js'
import styles from './FeedOrganizerPage.module.css'

export function FeedOrganizerPage({ api }: { api: ReturnType<typeof createApiClient> }) {
  const [error, setError] = useState('')
  const { feeds, categories, addFeed, removeFeed: deleteFeed } = useFeeds(api, setError)
  async function removeFeed(feed: Feed) {
    if (!confirm(`Delete feed "${feed.title}" ?`)) return
    try {
      await deleteFeed(feed)
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : String(error))
    }
  }
  const [feedSearch, setFeedSearch] = useState('')
  const [failedFeedsOnly, setFailedFeedsOnly] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const feedInputRef = useRef<HTMLInputElement>(null)
  const [newFeed, setNewFeed] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState('')
  function closeDialog() {
    if (adding) return
    setDialogOpen(false)
    setNewFeed('')
    setAddError('')
  }
  async function submitFeed(event: FormEvent) {
    event.preventDefault()
    if (adding) return
    setAdding(true)
    setAddError('')
    try {
      await addFeed(newFeed)
      setDialogOpen(false)
      setNewFeed('')
    } catch (error: unknown) {
      setAddError(error instanceof Error ? error.message : String(error))
    } finally {
      setAdding(false)
    }
  }
  const searchTerm = feedSearch.trim().toLocaleLowerCase()
  const filteredFeeds = feeds.filter((feed) => {
    if (failedFeedsOnly && !feed.last_error) return false
    const categoryNames = categories
      .filter((category) => feed.categoryIds.includes(category.id))
      .map((category) => category.name)
    return [feed.title, feed.url, ...categoryNames].some((value) =>
      value.toLocaleLowerCase().includes(searchTerm),
    )
  })
  return (
    <div className={styles.root}>
      {error && (
        <div role="alert" className={styles.error}>
          {error} <Button onClick={() => setError('')}>閉じる</Button>
        </div>
      )}
      <main className={styles.organize}>
        <h2>Feed organization</h2>
        <div className={styles.heading}>
          <h3>Feed list</h3>
          <IconButton
            icon={Plus}
            aria-label="Add new feed"
            data-tooltip="Add new feed"
            onClick={() => setDialogOpen(true)}
          />
        </div>
        {dialogOpen && (
          <Dialog
            title="Add new feed"
            onClose={closeDialog}
            initialFocusRef={feedInputRef}
            closeOnBackdrop={newFeed.length === 0 && !adding}
          >
            <form onSubmit={submitFeed}>
              <TextInput
                ref={feedInputRef}
                fullWidth
                label="Feed URL"
                type="url"
                value={newFeed}
                onChange={(e) => setNewFeed(e.target.value)}
                required
              />
              {addError && (
                <p className={styles.addError} role="alert">
                  {addError}
                </p>
              )}
              <DialogActions>
                <Button type="button" onClick={closeDialog} disabled={adding} variant="ghost">
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={adding}>
                  Add
                </Button>
              </DialogActions>
            </form>
          </Dialog>
        )}
        <div className={styles.feedFilters}>
          <TextInput
            fullWidth
            label="Seach feed"
            type="search"
            placeholder="title, URL, category"
            value={feedSearch}
            onChange={(e) => setFeedSearch(e.target.value)}
          />
          <CheckBox
            label="Only failed fetching feeds"
            checked={failedFeedsOnly}
            onChange={(e) => setFailedFeedsOnly(e.target.checked)}
          />
        </div>
        <p className={styles.count} aria-live="polite">
          {filteredFeeds.length} / {feeds.length}
        </p>
        {feeds.length === 0 ? (
          <p>No feeds.</p>
        ) : filteredFeeds.length === 0 ? (
          <p>No matching feeds.</p>
        ) : (
          <ul className={styles.organizeFeeds}>
            {filteredFeeds.map((feed) => (
              <li key={feed.id}>
                <div>
                  <div className={styles.feedTitle}>
                    {feed.site_url && /^https?:\/\//i.test(feed.site_url) ? (
                      <a href={feed.site_url} target="_blank" rel="noreferrer">
                        {feed.title}
                      </a>
                    ) : (
                      <span>{feed.title}</span>
                    )}
                  </div>
                  <div className={styles.feedUrl}>{feed.url}</div>
                  <div className={styles.category}>
                    {categories
                      .filter((category) => feed.categoryIds.includes(category.id))
                      .map((category) => category.name)
                      .join('，') || 'No categories'}
                  </div>
                  {feed.last_error && (
                    <p className={styles.feedError}>Fetch failed: {feed.last_error}</p>
                  )}
                </div>
                <Button
                  variant="danger"
                  icon={Trash}
                  size="sm"
                  aria-label={`Delete ${feed.title}`}
                  onClick={() => removeFeed(feed)}
                />
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
