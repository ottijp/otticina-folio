import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApiClient } from '../src/api.ts'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

test('認証切れの後は新しいCSRFトークンを取得してログインできる', async (t) => {
  // GIVEN
  let unauthorized = 0
  const requests = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    requests.push({ path, options })
    if (path === '/api/feeds') return json({ error: 'Unauthorized' }, 401)
    if (path === '/api/csrf') return json({ csrfToken: 'new-token' })
    return json({ csrfToken: 'session-token' })
  })
  const api = createApiClient(() => {
    unauthorized++
  })

  // WHEN
  await assert.rejects(api.listFeeds(), { status: 401 })
  await api.login('secret')

  // THEN
  assert.equal(unauthorized, 1)
  assert.deepEqual(
    requests.map(({ path }) => path),
    ['/api/feeds', '/api/csrf', '/api/session'],
  )
  assert.equal(requests[2].options.headers['X-CSRF-Token'], 'new-token')
})

test('ログイン後に古いリクエストの401が届いてもセッションを破棄しない', async (t) => {
  // GIVEN
  let unauthorized = 0
  let finishOldRequest
  t.mock.method(globalThis, 'fetch', (path) => {
    if (path === '/api/feeds')
      return new Promise((resolve) => {
        finishOldRequest = resolve
      })
    if (path === '/api/csrf') return Promise.resolve(json({ csrfToken: 'token' }))
    return Promise.resolve(json({ csrfToken: 'session-token' }))
  })
  const api = createApiClient(() => {
    unauthorized++
  })

  // WHEN
  const oldRequest = api.listFeeds()
  await api.login('secret')
  // ログイン後に古いリクエスト（401を返すフィード取得）が応答する
  finishOldRequest(json({ error: 'Unauthorized' }, 401))

  // THEN
  await assert.rejects(oldRequest, { status: 401 })
  assert.equal(unauthorized, 0)
})

test('ログイン失敗の401ではセッション切れを通知しない', async (t) => {
  // GIVEN
  let unauthorized = 0
  t.mock.method(globalThis, 'fetch', async (path) =>
    path === '/api/csrf' ? json({ csrfToken: 'token' }) : json({ error: 'Unauthorized' }, 401),
  )
  const api = createApiClient(() => {
    unauthorized++
  })

  // WHEN
  await assert.rejects(api.login('wrong'), { status: 401 })

  // THEN
  assert.equal(unauthorized, 0)
})
