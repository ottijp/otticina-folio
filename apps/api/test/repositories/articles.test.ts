import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../../src/db.js'
import { createQuery } from '../../src/query.js'
import { createArticleRepository } from '../../src/repositories/articles.js'

function seedArticles(db: ReturnType<typeof openDb>) {
  db.exec(`
    INSERT INTO feeds (id, url, title) VALUES
      (1, 'https://example.com/one', 'One'), (2, 'https://example.com/two', 'Two');
    INSERT INTO feed_categories (id, name) VALUES (1, 'Category'), (2, 'Other');
    INSERT INTO feed_category_assignments (feed_id, feed_category_id) VALUES (1, 1), (2, 1), (1, 2);
    INSERT INTO articles (id, feed_id, external_id, title, published_at, created_at, is_read, read_version) VALUES
      (2, 1, 'b', 'B', '2025-01-01T01:00:00.000Z', '2025-01-01 00:00:00', 1, 1),
      (3, 2, 'c', 'C', NULL, '2025-01-01 23:00:00', 0, 0),
      (4, 2, 'd', 'D', '2025-01-02T00:00:00.000Z', '2025-01-01 00:00:00', 0, 0);
      (1, 1, 'a', 'A', '2025-01-02T00:00:00.000Z', '2025-01-01 00:00:00', 0, 0),
  `)
}

describe('list', () => {
  test('公開日時と登録日時を比較し，同日時の記事もページ送りする', async () => {
    const db = openDb(':memory:')
    try {
      // GIVEN
      seedArticles(db)
      const articles = createArticleRepository(createQuery(db))
      const ids: number[] = []
      let after: number | undefined

      // WHEN
      for (let index = 0; index < 4; index++) {
        const page = await articles.list({ after, unread: false, limit: 1 })
        assert.equal(page.length, 1)
        after = page[0].id
        ids.push(after)
      }

      // THEN
      // 公開日時または登録日時の昇順，同日時はIDの降順で取得できている
      assert.deepEqual(ids, [2, 3, 4, 1])
      // これ以降は取得するものはない
      assert.deepEqual(await articles.list({ after, unread: false, limit: 1 }), [])
    } finally {
      db.close()
    }
  })

  test('フィード，カテゴリ，未読，カーソルの条件を組み合わせる', async () => {
    const db = openDb(':memory:')
    try {
      // GIVEN
      seedArticles(db)

      // WHEN
      const articles = createArticleRepository(createQuery(db))
      const category = await articles.list({ categoryId: 1, after: 2, unread: true, limit: 10 })
      const feed = await articles.list({ feedId: 1, categoryId: 2, unread: false, limit: 10 })
      const other = await articles.list({ categoryId: 2, unread: true, limit: 10 })

      // THEN
      assert.deepEqual(
        category.map((article) => article.id),
        [3, 4, 1],
      )
      assert.deepEqual(
        feed.map((article) => article.id),
        [2, 1],
      )
      assert.deepEqual(
        other.map((article) => article.id),
        [1],
      )
    } finally {
      db.close()
    }
  })
})

describe('markAllRead', () => {
  test('カテゴリ内の未読記事だけを更新し，既読記事のバージョンを維持する', async () => {
    const db = openDb(':memory:')
    try {
      // GIVEN
      seedArticles(db)
      const articles = createArticleRepository(createQuery(db))

      // WHEN / THEN
      assert.deepEqual(await articles.markAllRead({ categoryId: 2 }), [{ id: 1, read_version: 1 }])
      assert.deepEqual(await articles.markAllRead({ categoryId: 2 }), [])
      assert.deepEqual(
        db.prepare('SELECT id, is_read, read_version FROM articles ORDER BY id').all(),
        [
          { id: 1, is_read: 1, read_version: 1 },
          { id: 2, is_read: 1, read_version: 1 },
          { id: 3, is_read: 0, read_version: 0 },
          { id: 4, is_read: 0, read_version: 0 },
        ],
      )
    } finally {
      db.close()
    }
  })
})

describe('setReadBatch', () => {
  test('再送，競合，不存在を扱い，最新バージョンで更新できる', async () => {
    // GIVEN
    const db = openDb(':memory:')
    const articles = createArticleRepository(createQuery(db))
    try {
      db.exec(`
        INSERT INTO feeds (id, url, title) VALUES (1, 'https://example.com/feed', 'Example');
        INSERT INTO articles (id, feed_id, external_id, title) VALUES (1, 1, 'a', 'A'), (2, 1, 'b', 'B');
      `)
      assert.deepEqual(await articles.setReadBatch([{ id: 2, isRead: true, version: 0 }]), [
        { isRead: true, version: 1 },
      ])

      // WHEN / THEN
      // 存在・不存在なレコードの冪等な更新
      const updates = [
        // 存在するレコードの既読更新
        { id: 1, isRead: true, version: 0 },
        // 存在するレコードの未読更新
        { id: 2, isRead: false, version: 0 },
        // 不存在なレコードの更新
        { id: 3, isRead: true, version: 0 },
      ]
      const expected = [{ isRead: true, version: 1 }, { isRead: true, version: 1 }, undefined]
      assert.deepEqual(await articles.setReadBatch(updates), expected)
      assert.deepEqual(await articles.setReadBatch(updates), expected)
      // 最新バージョンで更新するとバージョンがインクリメントされる
      assert.deepEqual(await articles.setReadBatch([{ id: 2, isRead: false, version: 1 }]), [
        { isRead: false, version: 2 },
      ])
    } finally {
      db.close()
    }
  })
})
