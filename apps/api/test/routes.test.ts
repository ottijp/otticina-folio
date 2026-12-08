import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import type { createApp } from '../src/app.js'
import type { Db } from '../src/db.js'
import { createFeedRepository } from '../src/repositories/feeds.js'
import { createArticleRepository } from '../src/repositories/articles.js'
import { createAuthenticatedApp } from './test-app.js'

async function seedArticlesForFilters(app: ReturnType<typeof createApp>) {
  const feeds = createFeedRepository(app.kysely)
  await feeds.importSubscriptions([
    { url: 'https://example.com/one', title: 'One', category: 'First' },
    { url: 'https://example.com/two', title: 'Two', category: 'Second' },
  ])
  await feeds.saveFetchedFeed(
    1,
    {
      title: 'One',
      siteUrl: null,
      articles: [
        { externalId: 'a', title: 'A', url: null, content: '', publishedAt: null },
        { externalId: 'b', title: 'B', url: null, content: '', publishedAt: null },
      ],
    },
    '2026-01-01T00:00:00.000Z',
  )
  await feeds.saveFetchedFeed(
    2,
    {
      title: 'Two',
      siteUrl: null,
      articles: [{ externalId: 'c', title: 'C', url: null, content: '', publishedAt: null }],
    },
    '2026-01-01T00:00:00.000Z',
  )
  await createArticleRepository(app.kysely).setReadBatch([{ id: 2, isRead: true, version: 0 }])
}

function insertArticlesForPagination(db: Db) {
  db.exec(`
    WITH RECURSIVE numbers(n) AS (VALUES (1) UNION ALL SELECT n + 1 FROM numbers WHERE n < 503)
    INSERT INTO articles (id, feed_id, external_id, title)
    SELECT n, 1, CAST(n AS TEXT), CAST(n AS TEXT) FROM numbers;
  `)
}

describe('PUT /api/articles/read', () => {
  test('記事の一括更新は競合を返す', async (t) => {
    const { app, inject } = await createAuthenticatedApp(t)

    // GIVEN
    const feeds = createFeedRepository(app.kysely)
    await feeds.add('https://example.com/feed')
    await feeds.saveFetchedFeed(
      1,
      {
        title: 'Example',
        siteUrl: null,
        articles: [
          { externalId: 'a', title: 'A', url: null, content: '', publishedAt: null },
          { externalId: 'b', title: 'B', url: null, content: '', publishedAt: null },
        ],
      },
      '2026-01-01T00:00:00.000Z',
    )
    const batch = await inject({
      method: 'PUT',
      url: '/api/articles/read',
      payload: {
        updates: [
          { id: 1, isRead: true, version: 0 },
          { id: 2, isRead: true, version: 0 },
        ],
      },
    })
    assert.deepEqual(batch.json().results, [
      { id: 1, status: 'ok', isRead: true, version: 1 },
      { id: 2, status: 'ok', isRead: true, version: 1 },
    ])

    // WHEN
    // 古いバージョンに対して状態の異なるリクエストが行われる
    const conflict = await inject({
      method: 'PUT',
      url: '/api/articles/read',
      payload: { updates: [{ id: 1, isRead: false, version: 0 }] },
    })

    // THEN
    assert.equal(conflict.statusCode, 200)
    assert.deepEqual(conflict.json(), {
      results: [{ id: 1, status: 'conflict', isRead: true, version: 1 }],
    })
    assert.equal((await inject({ method: 'GET', url: '/api/articles' })).json().items.length, 2)
  })

  test('重複記事IDを拒否する', async (t) => {
    const { inject } = await createAuthenticatedApp(t)
    const valid = { id: 1, isRead: true, version: 0 }

    // WHEN
    // 同じ記事IDを含む一括更新が行われる
    const duplicate = await inject({
      method: 'PUT',
      url: '/api/articles/read',
      payload: { updates: [valid, valid] },
    })

    // THEN
    assert.equal(duplicate.statusCode, 400)
    assert.deepEqual(duplicate.json(), { error: 'Bad request' })
  })
})

describe('GET /api/feeds', () => {
  test('購読一覧はカテゴリ一覧と複数のカテゴリIDを返す', async (t) => {
    const { db, app, inject } = await createAuthenticatedApp(t)

    // GIVEN
    await createFeedRepository(app.kysely).importSubscriptions([
      { url: 'https://example.com/feed', title: 'Example', category: 'Tech' },
      { url: 'https://example.com/feed', title: 'Example', category: 'News' },
      { url: 'https://example.com/other', title: 'Other' },
    ])
    db.prepare("INSERT INTO feed_categories (name) VALUES ('Empty')").run()

    // WHEN
    const response = await inject({
      method: 'GET',
      url: '/api/feeds',
    })

    // THEN
    assert.equal(response.statusCode, 200)
    const result = response.json()
    assert.deepEqual(result.categories, [
      { id: 3, name: 'Empty' },
      { id: 2, name: 'News' },
      { id: 1, name: 'Tech' },
    ])
    assert.deepEqual(
      result.feeds.map((feed: { title: string; categoryIds: number[] }) => ({
        title: feed.title,
        categoryIds: feed.categoryIds,
      })),
      [
        { title: 'Example', categoryIds: [1, 2] },
        { title: 'Other', categoryIds: [] },
      ],
    )
  })
})

describe('POST /api/feeds', () => {
  test('追加したフィードが一覧で返る', async (t) => {
    const { inject } = await createAuthenticatedApp(t)

    // WHEN
    const added = await inject({
      method: 'POST',
      url: '/api/feeds',
      payload: { url: 'https://example.com/feed', title: 'Custom' },
    })

    // THEN
    // 現在は登録時のタイトル指定は未サポート
    assert.equal(added.statusCode, 200)
    const list = await inject({ method: 'GET', url: '/api/feeds' })
    assert.equal(list.statusCode, 200)
    assert.equal(list.json().feeds[0].url, 'https://example.com/feed')
    assert.equal(list.json().feeds[0].title, 'https://example.com/feed')
  })

  test('不正なフィードURLを拒否する', async (t) => {
    const { inject } = await createAuthenticatedApp(t)

    // WHEN
    const invalidUrl = await inject({
      method: 'POST',
      url: '/api/feeds',
      payload: { url: 'invalid' },
    })

    // THEN
    assert.equal(invalidUrl.statusCode, 400)
    assert.deepEqual(invalidUrl.json(), { error: 'Bad request' })
  })
})

describe('DELETE /api/feeds/:id', () => {
  test('存在しないフィードに404を返す', async (t) => {
    const { inject } = await createAuthenticatedApp(t)

    // WHEN
    const missingFeed = await inject({ method: 'DELETE', url: '/api/feeds/999' })

    // THEN
    assert.equal(missingFeed.statusCode, 404)
    assert.deepEqual(missingFeed.json(), { error: 'Not found' })
  })
})

describe('POST /api/articles/mark-read', () => {
  test('カテゴリの未読記事だけを既読にし，バージョンを更新する', async (t) => {
    const { app, inject } = await createAuthenticatedApp(t)

    // GIVEN
    await seedArticlesForFilters(app)

    // WHEN
    const response = await inject({
      method: 'POST',
      url: '/api/articles/mark-read',
      payload: { categoryId: 1 },
    })

    // THEN
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json().updated, [{ id: 1, read_version: 1 }])
  })
})

describe('GET /api/articles', () => {
  test('記事一覧に複数のフィルタを適用する', async (t) => {
    const { app, inject } = await createAuthenticatedApp(t)

    // GIVEN
    await seedArticlesForFilters(app)

    // WHEN
    // カテゴリ，フィード，カーソル，未読状態で絞り込む
    const filtered = await inject({
      method: 'GET',
      url: '/api/articles?after=1&feedId=2&categoryId=2&unread=true',
    })

    // THEN
    assert.equal(filtered.statusCode, 200)
    assert.deepEqual(
      filtered.json().items.map((article: { id: number }) => article.id),
      [3],
    )
  })

  test('未読のみの条件をfalseにすると既読と未読の両方を返す', async (t) => {
    const { app, inject } = await createAuthenticatedApp(t)

    // GIVEN
    await seedArticlesForFilters(app)

    // WHEN
    const all = await inject({ method: 'GET', url: '/api/articles?unread=false' })

    // THEN
    assert.deepEqual(
      all.json().items.map((article: { id: number }) => article.id),
      [1, 2, 3],
    )
    assert.deepEqual(
      all.json().items.map((article: { is_read: boolean }) => article.is_read),
      [false, true, false],
    )
  })

  test('件数を省略すると既定の50件を返す', async (t) => {
    const { db, app, inject } = await createAuthenticatedApp(t)

    // GIVEN
    await createFeedRepository(app.kysely).add('https://example.com/feed')
    insertArticlesForPagination(db)

    // WHEN
    const response = await inject({ method: 'GET', url: '/api/articles' })

    // THEN
    assert.equal(response.statusCode, 200)
    assert.equal(response.json().items.length, 50)
    assert.equal(response.json().nextBefore, undefined)
  })

  test('指定した件数の記事を返す', async (t) => {
    const { db, app, inject } = await createAuthenticatedApp(t)

    // GIVEN
    await createFeedRepository(app.kysely).add('https://example.com/feed')
    insertArticlesForPagination(db)

    // WHEN
    const response = await inject({ method: 'GET', url: '/api/articles?limit=500' })

    // THEN
    assert.equal(response.statusCode, 200)
    const items = response.json().items
    assert.equal(items.length, 500)
    assert.equal(items[0].id, 1)
    assert.equal(items.at(-1).id, 500)
  })

  test('カーソルより後の記事を返す', async (t) => {
    const { db, app, inject } = await createAuthenticatedApp(t)

    // GIVEN
    await createFeedRepository(app.kysely).add('https://example.com/feed')
    insertArticlesForPagination(db)

    // WHEN
    const response = await inject({ method: 'GET', url: '/api/articles?limit=500&after=500' })

    // THEN
    assert.equal(response.statusCode, 200)
    assert.deepEqual(
      response.json().items.map((item: { id: number }) => item.id),
      [501, 502, 503],
    )
  })

  for (const limit of ['1', '0001']) {
    test(`件数に${limit}を指定すると1件返す`, async (t) => {
      const { db, app, inject } = await createAuthenticatedApp(t)

      // GIVEN
      await createFeedRepository(app.kysely).add('https://example.com/feed')
      insertArticlesForPagination(db)

      // WHEN
      const response = await inject({ method: 'GET', url: `/api/articles?limit=${limit}` })

      // THEN
      assert.equal(response.statusCode, 200)
      assert.equal(response.json().items.length, 1)
    })
  }

  for (const { limit, description } of [
    { limit: '0', description: '0' },
    { limit: '501', description: '501' },
    { limit: '9'.repeat(400), description: '安全に変換できない値' },
  ]) {
    test(`範囲外の件数（${description}）を拒否する`, async (t) => {
      const { inject } = await createAuthenticatedApp(t)

      // WHEN
      const response = await inject({ method: 'GET', url: `/api/articles?limit=${limit}` })

      // THEN
      assert.equal(response.statusCode, 400)
    })
  }
})
