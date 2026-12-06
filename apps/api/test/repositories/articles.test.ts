import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../../src/db.js'
import { createQuery } from '../../src/query.js'
import { createArticleRepository } from '../../src/repositories/articles.js'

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
