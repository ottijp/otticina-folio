import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseOpml } from '../../src/parsers/opml.js'

test('複数カテゴリと入れ子の最内カテゴリを取り込む', () => {
  const xml = `<opml><body>
    <outline text="Tech"><outline text="Language"><outline text="First" xmlUrl="https://example.com/feed"/></outline></outline>
    <outline text="News"><outline text="First" xmlUrl="https://example.com/feed"/></outline>
    <outline text="Other" xmlUrl="https://example.com/other"/>
  </body></opml>`
  assert.deepEqual(parseOpml(xml), [
    { url: 'https://example.com/feed', title: 'First', category: 'Language' },
    { url: 'https://example.com/feed', title: 'First', category: 'News' },
    { url: 'https://example.com/other', title: 'Other', category: undefined },
  ])
})

test('閉じタグに不備があっても解析可能な入力は受け付ける', () => {
  assert.deepEqual(
    parseOpml(
      '<opml><body><outline text="Example" xmlUrl="https://example.com/feed"></body></opml>',
    ),
    [{ url: 'https://example.com/feed', title: 'Example', category: undefined }],
  )
})

test('解析不能な入力は拒否する', () => {
  assert.throws(() => parseOpml('not an OPML document'))
})
