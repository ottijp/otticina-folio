import type { TestContext } from 'node:test'
import type { InjectOptions } from 'fastify'
import assert from 'node:assert/strict'
import { createApp } from '../src/app.js'
import type { Config } from '../src/config.js'
import { openDb } from '../src/db.js'
import { TestConfig } from './test-config.js'

export function createTestApp(t: TestContext, config: Config = new TestConfig()) {
  const db = openDb(':memory:')
  let app
  try {
    app = createApp({ db, config })
  } catch (error) {
    db.close()
    throw error
  }
  t.after(async () => {
    try {
      await app.close()
    } finally {
      db.close()
    }
  })
  return { db, app }
}

export async function createAuthenticatedApp(t: TestContext, config: Config = new TestConfig()) {
  const { db, app } = createTestApp(t, config)
  const login = await app.inject({
    method: 'POST',
    url: '/api/token',
    payload: { loginSecret: config.loginSecret },
  })
  assert.equal(login.statusCode, 200)
  const token: unknown = login.json().accessToken
  assert.equal(typeof token, 'string')
  const inject = (options: InjectOptions) =>
    app.inject({ ...options, headers: { ...options.headers, authorization: `Bearer ${token}` } })
  return { db, app, inject }
}
