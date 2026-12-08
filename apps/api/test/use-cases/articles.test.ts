import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ReadUpdate } from '../../src/repositories/articles.js'
import { createArticleUseCases } from '../../src/use-cases/articles.js'

test('リポジトリの状態から成功，競合，記事なしを判定する', async (t) => {
  // GIVEN
  const updates: ReadUpdate[] = [
    { id: 1, isRead: true, version: 0 },
    { id: 2, isRead: false, version: 0 },
    { id: 3, isRead: true, version: 0 },
  ]
  const setReadBatch = t.mock.fn<
    (items: ReadUpdate[]) => Promise<({ isRead: boolean; version: number } | undefined)[]>
  >(async () => [{ isRead: true, version: 1 }, { isRead: true, version: 2 }, undefined])
  const repository = {
    list: async () => [],
    markAllRead: async () => [],
    setReadBatch,
  }

  // WHEN
  const useCases = createArticleUseCases(repository)

  // THEN
  assert.deepEqual(await useCases.setReadBatch(updates), [
    { id: 1, status: 'ok', isRead: true, version: 1 },
    { id: 2, status: 'conflict', isRead: true, version: 2 },
    { id: 3, status: 'not_found' },
  ])
  assert.equal(setReadBatch.mock.callCount(), 1)
  assert.deepEqual(setReadBatch.mock.calls[0].arguments, [updates])
})
