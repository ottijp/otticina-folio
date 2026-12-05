import { createHash } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseFeed } from '../../src/parsers/feed.js'

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

test('RSSを解析し，IDの優先順位と本文を処理する', () => {
  const parsed = parseFeed(`
    <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
      <channel><title>Example</title><link>https://example.com/</link><description>Feed</description>
        <item><guid isPermaLink="false">existing-id</guid><link>https://example.com/1</link><title>First</title><description>Summary</description><content:encoded><![CDATA[<p>Body</p><script>bad()</script>]]></content:encoded><pubDate>Wed, 02 Dec 2026 12:00:00 GMT</pubDate></item>
        <item><link>https://example.com/2</link><title>Second</title></item>
        <item><title>Without ID</title></item>
      </channel>
    </rss>
  `)
  assert.equal(parsed.title, 'Example')
  assert.equal(parsed.siteUrl, 'https://example.com/')
  assert.deepEqual(
    parsed.articles.map((item) => item.externalId),
    ['existing-id', 'https://example.com/2', hash({ title: 'Without ID' })],
  )
  assert.equal(parsed.articles[0].content, '<p>Body</p>')
  assert.equal(parsed.articles[0].publishedAt, '2026-12-02T12:00:00.000Z')
})

test('Atomを解析し，IDとリンクを維持する', () => {
  const atom = parseFeed(`
    <feed xmlns="http://www.w3.org/2005/Atom"><title>Atom feed</title><link href="https://example.com/"/>
      <entry><id>urn:example:1</id><title>Atom item</title><link href="https://example.com/1"/><content type="html">&lt;p&gt;Content&lt;/p&gt;</content><updated>2026-01-01T00:00:00Z</updated></entry>
    </feed>
  `)
  assert.equal(atom.title, 'Atom feed')
  assert.equal(atom.siteUrl, 'https://example.com/')
  assert.deepEqual(atom.articles, [
    {
      externalId: 'urn:example:1',
      title: 'Atom item',
      url: 'https://example.com/1',
      content: '<p>Content</p>',
      publishedAt: '2026-01-01T00:00:00.000Z',
    },
  ])
})

test('RSS 1.0（RDF）を解析し，IDとタイトルを維持する', () => {
  const rdf = parseFeed(`
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/">
      <channel rdf:about="https://example.com/"><title>RDF feed</title><link>https://example.com/</link></channel>
      <item rdf:about="https://example.com/1"><title>RDF item</title><link>https://example.com/1</link></item>
    </rdf:RDF>
  `)
  assert.equal(rdf.articles[0].externalId, 'https://example.com/1')
  assert.equal(rdf.articles[0].title, 'RDF item')
})

test('閉じタグに不備があっても解析可能な入力は受け付ける', () => {
  assert.equal(parseFeed('<rss><channel><title>Example</title></rss>').title, 'Example')
})

test('解析不能な入力は拒否する', () => {
  assert.throws(() => parseFeed('not a feed'))
})

test('IDやURLのない記事は同じ入力から同じIDを生成する', () => {
  const xml =
    '<rss><channel><title>Feed</title><item/><item><title>Article</title></item></channel></rss>'
  const first = parseFeed(xml)
  const second = parseFeed(xml)
  assert.equal(first.articles.length, 1)
  assert.equal(first.articles[0].externalId, second.articles[0].externalId)
})
