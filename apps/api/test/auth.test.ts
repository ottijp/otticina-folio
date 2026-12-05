import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { TestConfig } from './test-config.js'
import { createAuthenticatedApp, createTestApp } from './test-app.js'

const config = new TestConfig()
const originHeaders = { origin: 'https://folio.example.local', host: 'folio.example.local' }

async function createSessionCookie(app: ReturnType<typeof createTestApp>['app']) {
  const bootstrap = await app.inject({ method: 'GET', url: '/api/csrf' })
  const login = await app.inject({
    method: 'POST',
    url: '/api/session',
    headers: {
      ...originHeaders,
      cookie: String(bootstrap.headers['set-cookie']).split(';')[0],
      'x-csrf-token': bootstrap.json().csrfToken,
    },
    payload: { loginSecret: config.loginSecret },
  })
  assert.equal(login.statusCode, 200)
  return String(login.headers['set-cookie']).split(';')[0]
}

test('未知のルートにも認証と404ハンドラを適用する', async (t) => {
  const { app, inject } = await createAuthenticatedApp(t, config)

  // WHEN
  const anonymous = await app.inject({ method: 'GET', url: '/unknown' })

  // THEN
  assert.equal(anonymous.statusCode, 401)
  assert.deepEqual(anonymous.json(), { error: 'Unauthorized' })
  assert.equal(anonymous.headers['cache-control'], 'no-store')

  // WHEN
  const authenticated = await inject({ method: 'GET', url: '/unknown' })

  // THEN
  assert.equal(authenticated.statusCode, 404)
  assert.deepEqual(authenticated.json(), { error: 'Not found' })
  assert.equal(authenticated.headers['cache-control'], 'no-store')
})

test('ログインに似た未知のパスも未認証では拒否する', async (t) => {
  const { app } = createTestApp(t, config)

  // WHEN
  const response = await app.inject({ method: 'POST', url: '/api/session/other', payload: {} })

  // THEN
  assert.equal(response.statusCode, 401)
})

describe('セッション認証', () => {
  test('ログインシークレットとCSRFトークンによるログイン後にCookie認証し，ログアウトできる', async (t) => {
    const { app } = createTestApp(t, config)

    // GIVEN
    const bootstrap = await app.inject({ method: 'GET', url: '/api/csrf' })
    assert.equal(bootstrap.statusCode, 200)
    const csrf = bootstrap.json().csrfToken as string
    const anonymousCookie = String(bootstrap.headers['set-cookie']).split(';')[0]
    const validHeaders = { ...originHeaders, cookie: anonymousCookie, 'x-csrf-token': csrf }

    // WHEN / THEN
    // 認証情報，Origin，CSRFトークンの組み合わせを確認する
    assert.equal((await app.inject({ method: 'GET', url: '/api/feeds' })).statusCode, 401)
    assert.equal((await app.inject({ method: 'GET', url: '/api/session' })).statusCode, 401)
    // オリジンが異なる
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/session',
          headers: { ...validHeaders, origin: 'https://evil.example' },
          payload: { loginSecret: 'secret' },
        })
      ).statusCode,
      403,
    )
    // CSRFトークンがない
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/session',
          headers: { ...originHeaders, cookie: anonymousCookie },
          payload: { loginSecret: 'secret' },
        })
      ).statusCode,
      403,
    )
    // ログインシークレットが間違っている
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/session',
          headers: validHeaders,
          payload: { loginSecret: 'wrong' },
        })
      ).statusCode,
      401,
    )
    // 多重のCSRFトークン
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/session',
          headers: { ...validHeaders, 'x-csrf-token': [csrf, csrf] },
          payload: { loginSecret: 'secret' },
        })
      ).statusCode,
      403,
    )

    // WHEN
    // 正しい認証情報でログインする
    const login = await app.inject({
      method: 'POST',
      url: '/api/session?source=web',
      headers: validHeaders,
      payload: { loginSecret: 'secret' },
    })

    // THEN
    assert.equal(login.statusCode, 200)
    const setCookie = String(login.headers['set-cookie'])
    assert.match(setCookie, /HttpOnly/)
    assert.match(setCookie, /Secure/)
    assert.match(setCookie, /SameSite=Strict/)
    assert.match(setCookie, /Max-Age=2592000/)
    const cookie = setCookie.split(';')[0]
    const authorized = {
      ...originHeaders,
      cookie,
      'x-csrf-token': login.json().csrfToken as string,
    }
    // 正しいGETリクエスト
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/session', headers: { cookie } })).statusCode,
      200,
    )
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/feeds', headers: { cookie } })).statusCode,
      200,
    )
    // CSRFトークンが不正なPOSTリクエスト
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/feeds',
          headers: { ...authorized, 'x-csrf-token': 'wrong' },
          payload: { url: 'https://example.com/feed' },
        })
      ).statusCode,
      403,
    )
    // オリジンが異なるPOSTリクエスト
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/feeds',
          headers: { ...authorized, origin: 'https://evil.example' },
          payload: { url: 'https://example.com/feed' },
        })
      ).statusCode,
      403,
    )
    // 正しいPOSTリクエスト
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/feeds',
          headers: authorized,
          payload: { url: 'https://example.com/feed' },
        })
      ).statusCode,
      200,
    )

    // WHEN
    const logout = await app.inject({ method: 'DELETE', url: '/api/session', headers: authorized })

    // THEN
    assert.equal(logout.statusCode, 200)
    assert.match(String(logout.headers['set-cookie']), /Max-Age=0/)
    const clearedCookie = String(logout.headers['set-cookie']).split(';')[0]
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/feeds', headers: { cookie: clearedCookie } }))
        .statusCode,
      401,
    )
    // 認証情報はsecure cookieでありサーバには持たないので，ログアウト前のcookieを使って認証が通るのは正常
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/feeds', headers: { cookie } })).statusCode,
      200,
    )
  })

  test('セッション鍵の交換で既存Cookieを無効化できる', async (t) => {
    const { app: oldApp } = createTestApp(t, config)

    // GIVEN
    const bootstrap = await oldApp.inject({ method: 'GET', url: '/api/csrf' })
    const login = await oldApp.inject({
      method: 'POST',
      url: '/api/session',
      headers: {
        ...originHeaders,
        cookie: String(bootstrap.headers['set-cookie']).split(';')[0],
        'x-csrf-token': bootstrap.json().csrfToken,
      },
      payload: { loginSecret: 'secret' },
    })
    const cookie = String(login.headers['set-cookie']).split(';')[0]

    // WHEN
    // ログインシークレットの変更
    const { app: changedSecret } = createTestApp(t, new TestConfig({ loginSecret: 'new-secret' }))

    // THEN
    // ログインシークレットの変更ではCookieは無効にならない
    assert.equal(
      (await changedSecret.inject({ method: 'GET', url: '/api/feeds', headers: { cookie } }))
        .statusCode,
      200,
    )

    // WHEN
    // セッションキーの変更
    const { app: newApp } = createTestApp(t, new TestConfig({ sessionKey: Buffer.alloc(32, 2) }))

    // THEN
    // セッションキーを交換するとCookieは無効になる
    assert.equal(
      (await newApp.inject({ method: 'GET', url: '/api/feeds', headers: { cookie } })).statusCode,
      401,
    )
    assert.equal(
      (
        await newApp.inject({
          method: 'GET',
          url: '/api/feeds',
          headers: { authorization: 'Bearer secret' },
        })
      ).statusCode,
      401,
    )
  })

  test('ログイン時に環境に応じてOriginを検証する', async (t) => {
    const cases = [
      // development=true では同一ホスト・同一ポートであればhttpを許可する
      { development: true, host: 'localhost:5173', origin: 'http://localhost:5173', status: 200 },
      { development: true, host: 'localhost:5173', origin: 'http://localhost:5174', status: 403 },
      { development: true, host: 'localhost:5173', origin: 'http://127.0.0.1:5173', status: 403 },
      { development: true, host: 'localhost:5173', origin: 'http://[::1]:5173', status: 403 },
      { development: true, host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', status: 200 },
      { development: true, host: '[::1]:5173', origin: 'http://[::1]:5173', status: 200 },
      {
        development: true,
        host: 'example.com:5173',
        origin: 'http://example.com:5173',
        status: 200,
      },
      { development: true, host: 'localhost:5173', origin: 'http://evil.example', status: 403 },
      // development=false では同一ホスト・同一ポートのhttpsのみ許可する
      { development: false, host: 'localhost:5173', origin: 'http://localhost:5173', status: 403 },
      { development: false, host: 'folio.example', origin: 'https://folio.example', status: 200 },
      { development: false, host: 'folio.example', origin: 'https://evil.example', status: 403 },
      {
        development: false,
        host: 'folio.example',
        origin: 'https://folio.example:444',
        status: 403,
      },
      { development: false, host: 'folio.example', origin: 'null', status: 403 },
      {
        development: false,
        host: 'folio.example',
        origin: 'https://folio.example/path',
        status: 403,
      },
      { development: false, host: 'folio.example', origin: undefined, status: 403 },
    ]
    for (const development of [false, true]) {
      const { app } = createTestApp(t, new TestConfig({ development }))

      // GIVEN
      const bootstrap = await app.inject({ method: 'GET', url: '/api/csrf' })
      const cookie = String(bootstrap.headers['set-cookie']).split(';')[0]
      const token = bootstrap.json().csrfToken

      for (const example of cases.filter((item) => item.development === development)) {
        // WHEN
        const response = await app.inject({
          method: 'POST',
          url: '/api/session',
          headers: {
            host: example.host,
            ...(example.origin === undefined ? {} : { origin: example.origin }),
            cookie,
            'x-csrf-token': token,
          },
          payload: { loginSecret: 'secret' },
        })

        // THEN
        assert.equal(response.statusCode, example.status, `Origin: ${example.origin}`)
        if (example.status === 403) {
          assert.deepEqual(response.json(), { error: 'Forbidden' })
        }
      }
    }
  })

  test('期限切れまたは改ざんされたセッションCookieは拒否する', async (t) => {
    const { app } = createTestApp(t, config)

    // GIVEN
    await app.ready()
    // unix epoch time = 1 の期限切れトークンを発行
    const expired = app.createSecureSession({ authenticated: true, __ts: 1 })
    const encoded = encodeURIComponent(app.encodeSecureSession(expired))
    const headers = { cookie: `__Host-folio_secure_session=${encoded}` }

    // WHEN / THEN
    // 期限切れCookieを拒否する
    assert.equal((await app.inject({ method: 'GET', url: '/api/feeds', headers })).statusCode, 401)

    // WHEN / THEN
    // 改ざんされたCookieを拒否する
    const malformed = { cookie: '__Host-folio_secure_session=invalid' }
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/feeds', headers: malformed })).statusCode,
      401,
    )
  })

})

describe('トークン認証', () => {
  test('Bearer認証はCSRFトークンを必要としない', async (t) => {
    const { inject } = await createAuthenticatedApp(t, config)

    // WHEN / THEN
    assert.equal((await inject({ method: 'GET', url: '/api/feeds' })).statusCode, 200)
    assert.equal(
      (
        await inject({
          method: 'POST',
          url: '/api/feeds',
          payload: { url: 'https://example.com/feed' },
        })
      ).statusCode,
      200,
    )
  })

  test('モバイルトークンはアクセストークンだけを更新し，種別と期限を検証する', async (t) => {
    const { app } = createTestApp(t, config)
    const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload })

    // WHEN
    // 不正なログインシークレット
    const unauthorized = await post('/api/token', { loginSecret: 'wrong' })

    // THEN
    assert.equal(unauthorized.statusCode, 401)
    assert.deepEqual(unauthorized.json(), { error: 'Unauthorized' })

    // WHEN
    // トークンを発行
    const issued = await post('/api/token', { loginSecret: 'secret' })

    // THEN
    assert.equal(issued.statusCode, 200)
    assert.equal(issued.headers['set-cookie'], undefined)
    const first = issued.json()

    // WHEN / THEN
    // アクセストークンでのみAPIリクエストが正常応答される
    const get = (token: string) =>
      app.inject({
        method: 'GET',
        url: '/api/feeds',
        headers: { authorization: `Bearer ${token}` },
      })
    assert.equal((await get('secret')).statusCode, 401)
    assert.equal((await get(first.refreshToken)).statusCode, 401)
    assert.equal((await get(first.accessToken)).statusCode, 200)
    // アクセストークンでのアクセストークン更新は拒否される
    assert.equal(
      (await post('/api/token/refresh', { refreshToken: first.accessToken })).statusCode,
      401,
    )

    // WHEN
    // アクセストークンを更新する
    const refreshed = await post('/api/token/refresh', { refreshToken: first.refreshToken })

    // THEN
    assert.equal(refreshed.statusCode, 200)
    const second = refreshed.json()
    assert.equal(second.refreshToken, undefined)
    // 認証情報はサーバには持たないので，更新前のトークンを使って認証が通るのは正常
    assert.equal((await get(first.accessToken)).statusCode, 200)
    assert.equal((await get(second.accessToken)).statusCode, 200)
    assert.equal(
      (await post('/api/token/refresh', { refreshToken: first.refreshToken })).statusCode,
      200,
    )

    // WHEN
    // リフレッシュトークンを更新する
    const renewed = await post('/api/token/renew', { refreshToken: first.refreshToken })

    // THEN
    assert.equal(renewed.statusCode, 200)
    assert.equal(renewed.json().accessToken, undefined)
    assert.notEqual(renewed.json().refreshToken, first.refreshToken)
    assert.equal(
      (await post('/api/token/refresh', { refreshToken: renewed.json().refreshToken })).statusCode,
      200,
    )
    // アクセストークンでのリフレッシュトークン更新は拒否される
    assert.equal(
      (await post('/api/token/renew', { refreshToken: first.accessToken })).statusCode,
      401,
    )

    // GIVEN
    // unix epoch time = 1 の期限切れトークンを発行
    const expired = (tokenType: string) =>
      Buffer.from(
        app.encodeSecureSession(app.createSecureSession({ tokenType, tokenExpiresAt: 1 })),
      ).toString('base64url')

    // WHEN / THEN
    // 期限切れトークンを拒否する
    assert.equal((await get(expired('access'))).statusCode, 401)
    assert.equal(
      (await post('/api/token/refresh', { refreshToken: expired('refresh') })).statusCode,
      401,
    )
    assert.equal(
      (await post('/api/token/renew', { refreshToken: expired('refresh') })).statusCode,
      401,
    )

    // WHEN / THEN
    // 改ざんされたトークンを拒否する
    assert.equal((await get(`${first.accessToken.slice(0, -2)}xx`)).statusCode, 401)

    // GIVEN
    // セッションキーを変更する
    const { app: changedApp } = createTestApp(
      t,
      new TestConfig({ sessionKey: Buffer.alloc(32, 2) }),
    )

    // WHEN / THEN
    // セッションキー変更前に発行したトークンを拒否する
    assert.equal(
      (
        await changedApp.inject({
          method: 'GET',
          url: '/api/feeds',
          headers: { authorization: `Bearer ${first.accessToken}` },
        })
      ).statusCode,
      401,
    )
    assert.equal(
      (
        await changedApp.inject({
          method: 'POST',
          url: '/api/token/refresh',
          payload: { refreshToken: first.refreshToken },
        })
      ).statusCode,
      401,
    )
  })
})

describe('セッションとトークンの併用', () => {
  test('セッションCookieがあってもCSRFトークンなしでトークンを発行できる', async (t) => {
    const { app } = createTestApp(t, config)

    // GIVEN
    const cookie = await createSessionCookie(app)
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/session', headers: { cookie } })).statusCode,
      200,
    )

    // WHEN
    const response = await app.inject({
      method: 'POST',
      url: '/api/token',
      headers: { cookie },
      payload: { loginSecret: config.loginSecret },
    })

    // THEN
    assert.equal(response.statusCode, 200)
    assert.equal(typeof response.json().accessToken, 'string')
  })

  test('Bearer認証があってもセッションログインにはCSRFトークンが必要', async (t) => {
    const { inject } = await createAuthenticatedApp(t, config)

    // WHEN
    const response = await inject({
      method: 'POST',
      url: '/api/session',
      headers: originHeaders,
      payload: { loginSecret: config.loginSecret },
    })

    // THEN
    assert.equal(response.statusCode, 403)
  })

  test('有効なセッションと無効なBearerを併用した場合はCSRFトークンが必要', async (t) => {
    const { app } = createTestApp(t, config)

    // GIVEN
    const cookie = await createSessionCookie(app)
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/session', headers: { cookie } })).statusCode,
      200,
    )

    // WHEN
    const response = await app.inject({
      method: 'POST',
      url: '/api/feeds',
      headers: { ...originHeaders, cookie, authorization: 'Bearer invalid' },
      payload: { url: 'https://example.com/feed' },
    })

    // THEN
    assert.equal(response.statusCode, 403)
  })
})
