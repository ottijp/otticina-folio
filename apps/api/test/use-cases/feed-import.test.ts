import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { OpmlSubscription } from '../../src/parsers/opml.js'
import { createFeedImportUseCases } from '../../src/use-cases/feed-import.js'
import { createTestFeedRepository } from '../test-feed-repository.js'

test('OPMLの購読をリポジトリへ渡し，件数を返す', async (t) => {
  const importSubscriptions = t.mock.fn<(subscriptions: OpmlSubscription[]) => Promise<void>>(
    async () => {},
  )
  const importer = createFeedImportUseCases(createTestFeedRepository({ importSubscriptions }))
  const count = await importer.importOpml(
    '<opml><body><outline text="Tech"><outline text="Example" xmlUrl="https://example.com/feed"/></outline><outline text="Other" xmlUrl="https://example.com/other"/></body></opml>',
  )
  assert.equal(count, 2)
  assert.equal(importSubscriptions.mock.callCount(), 1)
  assert.deepEqual(importSubscriptions.mock.calls[0].arguments, [
    [
      { url: 'https://example.com/feed', title: 'Example', category: 'Tech' },
      { url: 'https://example.com/other', title: 'Other', category: undefined },
    ],
  ])
})

test('不正なOPMLはリポジトリに渡さない', async (t) => {
  const importSubscriptions = t.mock.fn<(subscriptions: OpmlSubscription[]) => Promise<void>>(
    async () => {},
  )
  const importer = createFeedImportUseCases(createTestFeedRepository({ importSubscriptions }))
  await assert.rejects(
    importer.importOpml(
      '<opml><body><outline xmlUrl="https://example.com/feed"/><outline xmlUrl="file:///bad"/></body></opml>',
    ),
    /Invalid feed URL/,
  )
  assert.equal(importSubscriptions.mock.callCount(), 0)
})
