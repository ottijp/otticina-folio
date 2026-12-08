import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../../src/db.js'
import { createQuery } from '../../src/query.js'
import { createFeedRepository } from '../../src/repositories/feeds.js'
import { createArticleRepository } from '../../src/repositories/articles.js'

describe('importSubscriptions', () => {
  test('フィードを再投入しても，重複せず複数カテゴリとの関連を維持する', async () => {
    // GIVEN
    const db = openDb(':memory:')
    const feeds = createFeedRepository(createQuery(db))
    const subscriptions = [
      { url: 'https://example.com/feed', title: 'Example', category: '言語' },
      { url: 'https://example.com/feed', title: 'Example', category: 'ニュース' },
      { url: 'https://example.com/other', title: 'Other' },
    ]
    try {
      await feeds.importSubscriptions(subscriptions)

      // WHEN
      await feeds.importSubscriptions(subscriptions)

      // THEN
      assert.deepEqual(db.prepare('SELECT url, title FROM feeds ORDER BY id').all(), [
        { url: 'https://example.com/feed', title: 'Example' },
        { url: 'https://example.com/other', title: 'Other' },
      ])
      assert.deepEqual(
        db
          .prepare(
            `SELECT f.url, c.name FROM feed_category_assignments a
        JOIN feeds f ON f.id = a.feed_id
        JOIN feed_categories c ON c.id = a.feed_category_id
        ORDER BY c.name`,
          )
          .all(),
        [
          { url: 'https://example.com/feed', name: 'ニュース' },
          { url: 'https://example.com/feed', name: '言語' },
        ],
      )
    } finally {
      db.close()
    }
  })
})

describe('list', () => {
  test('一覧は空カテゴリと各フィードのカテゴリIDを返す', async () => {
    // GIVEN
    const db = openDb(':memory:')
    const feeds = createFeedRepository(createQuery(db))
    try {
      db.exec(`
      INSERT INTO feed_categories (id, name) VALUES (1, '言語'), (2, 'ニュース'), (3, '空');
      INSERT INTO feeds (id, url, title) VALUES
        (1, 'https://example.com/feed', 'Example'),
        (2, 'https://example.com/other', 'Other');
      INSERT INTO feed_category_assignments (feed_id, feed_category_id) VALUES (1, 1), (1, 2);
      INSERT INTO articles (feed_id, external_id, title) VALUES (1, 'article-1', 'Article');
      INSERT INTO articles (feed_id, external_id, title, is_read) VALUES (1, 'article-2', 'Read', 1);
    `)
      // WHEN
      const result = await feeds.list()

      // THEN
      assert.deepEqual(result.categories, [
        { id: 2, name: 'ニュース' },
        { id: 3, name: '空' },
        { id: 1, name: '言語' },
      ])
      assert.deepEqual(
        result.feeds.map(({ title, categoryIds }) => ({ title, categoryIds })),
        [
          { title: 'Example', categoryIds: [1, 2] },
          { title: 'Other', categoryIds: [] },
        ],
      )
      assert.deepEqual(
        result.feeds.map(({ articleCount }) => articleCount),
        [2, 0],
      )
      assert.deepEqual(
        result.feeds.map(({ unreadCount }) => unreadCount),
        [1, 0],
      )
    } finally {
      db.close()
    }
  })
})

describe('saveFetchedFeed', () => {
  test('既存記事を更新しても重複せず既読状態とバージョンを維持する', async () => {
    // GIVEN
    const db = openDb(':memory:')
    const query = createQuery(db)
    const feeds = createFeedRepository(query)
    const articles = createArticleRepository(query)
    const article = {
      externalId: 'article-1',
      title: 'Old',
      url: null,
      content: '',
      publishedAt: null,
    }
    try {
      await feeds.add('https://example.com/feed')
      await feeds.saveFetchedFeed(
        1,
        { title: 'Feed', siteUrl: null, articles: [article] },
        '2026-01-01T00:00:00.000Z',
      )
      assert.deepEqual(await articles.setReadBatch([{ id: 1, isRead: true, version: 0 }]), [
        { isRead: true, version: 1 },
      ])

      // WHEN
      await feeds.saveFetchedFeed(
        1,
        { title: 'Feed', siteUrl: null, articles: [{ ...article, title: 'Updated' }] },
        '2026-01-02T00:00:00.000Z',
      )

      // THEN
      assert.deepEqual(
        db.prepare('SELECT external_id, title, is_read, read_version FROM articles').all(),
        [{ external_id: 'article-1', title: 'Updated', is_read: 1, read_version: 1 }],
      )
    } finally {
      db.close()
    }
  })

  test('取得失敗後の成功でエラーを消す', async () => {
    // GIVEN
    const db = openDb(':memory:')
    const feeds = createFeedRepository(createQuery(db))
    try {
      await feeds.add('https://example.com/feed')
      await feeds.recordFetchFailure(1, 'HTTP 503', '2026-01-01T00:00:00.000Z')
      assert.deepEqual(db.prepare('SELECT title, last_error, fetched_at FROM feeds').get(), {
        title: 'https://example.com/feed',
        last_error: 'HTTP 503',
        fetched_at: '2026-01-01T00:00:00.000Z',
      })

      // WHEN
      await feeds.saveFetchedFeed(
        1,
        {
          title: 'Updated feed',
          siteUrl: null,
          articles: [
            {
              externalId: 'a',
              title: 'Article',
              url: null,
              content: '<p>Text</p>',
              publishedAt: null,
            },
          ],
        },
        '2026-01-02T00:00:00.000Z',
      )

      // THEN
      assert.deepEqual(db.prepare('SELECT title, last_error, fetched_at FROM feeds').get(), {
        title: 'Updated feed',
        last_error: null,
        fetched_at: '2026-01-02T00:00:00.000Z',
      })
    } finally {
      db.close()
    }
  })
})
