import { test } from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { applyMigrations } from '../../src/migrations/index.js'
import { openDb } from '../../src/db.js'

test('新規DBにマイグレーションを適用し，再実行してもデータを保持する', () => {
  const db = openDb(':memory:')
  try {
    assert.equal(db.pragma('user_version', { simple: true }), 1)
    db.prepare("INSERT INTO feeds(url,title) VALUES ('https://example.com/feed','Example')").run()
    applyMigrations(db)
    assert.equal((db.prepare('SELECT count(*) AS n FROM feeds').get() as { n: number }).n, 1)
    assert.equal(db.pragma('user_version', { simple: true }), 1)
  } finally {
    db.close()
  }
})

test('失敗したマイグレーションは変更とバージョンをロールバックする', () => {
  const db = new Database(':memory:')
  try {
    assert.throws(
      () =>
        applyMigrations(db, [
          {
            version: 1,
            migrate(database) {
              database.exec('CREATE TABLE temporary_data (id INTEGER)')
              throw new Error('failed')
            },
          },
        ]),
      /failed/,
    )
    assert.equal(db.pragma('user_version', { simple: true }), 0)
    assert.equal(
      db.prepare("SELECT name FROM sqlite_master WHERE name = 'temporary_data'").get(),
      undefined,
    )
    applyMigrations(db)
    assert.equal(db.pragma('user_version', { simple: true }), 1)
  } finally {
    db.close()
  }
})

test('アプリより新しいDBバージョンは拒否する', () => {
  const db = new Database(':memory:')
  try {
    db.exec('PRAGMA user_version = 999')
    assert.throws(() => applyMigrations(db), /Unsupported database version/)
    assert.equal(db.pragma('user_version', { simple: true }), 999)
  } finally {
    db.close()
  }
})
