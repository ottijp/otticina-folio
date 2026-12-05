import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../src/db.js'
import { createQuery } from '../src/query.js'

test('共有接続の更新は実行中のトランザクションの終了を待つ', async () => {
  const db = openDb(':memory:')
  const query = createQuery(db)
  const updated = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  try {
    db.exec(`
      INSERT INTO feeds (id, url, title) VALUES (1, 'https://example.com/feed', 'Example');
      INSERT INTO articles (id, feed_id, external_id, title) VALUES (1, 1, 'a', 'A');
    `)
    const first = query.transaction().execute(async (trx) => {
      await trx
        .updateTable('articles')
        .set({ is_read: 1, read_version: 1 })
        .where('id', '=', 1)
        .execute()
      updated.resolve()
      await release.promise
    })
    await updated.promise

    let secondCompleted = false
    const second = query
      .transaction()
      .execute(async (trx) =>
        trx
          .updateTable('articles')
          .set({ title: 'Updated' })
          .where('id', '=', 1)
          .returning(['is_read', 'read_version'])
          .executeTakeFirstOrThrow(),
      )
      .finally(() => {
        secondCompleted = true
      })
    try {
      // firstの更新完了まで待つ
      await new Promise<void>((resolve) => setImmediate(resolve))
      // この時点でsecondは完了していないはずである
      assert.equal(secondCompleted, false)
    } finally {
      // firstを完了させる
      release.resolve()
      await first
    }
    // secondはfirstが更新したものを取得できる
    assert.deepEqual(await second, { is_read: 1, read_version: 1 })
  } finally {
    db.close()
  }
})
