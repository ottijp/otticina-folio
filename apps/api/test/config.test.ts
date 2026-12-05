import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DefaultConfig } from '../src/config.js'

const validEnv = { LOGIN_SECRET: 'secret', SESSION_KEY: 'a1'.repeat(32) }

test('DBパスは環境設定から決定し，本番では指定を必須にする', () => {
  assert.equal(new DefaultConfig(validEnv).databasePath, 'data/folio.sqlite')
  assert.equal(
    new DefaultConfig({ ...validEnv, NODE_ENV: 'development', DB_PATH: '' }).databasePath,
    'data/folio.sqlite',
  )
  assert.equal(
    new DefaultConfig({ ...validEnv, NODE_ENV: 'production', DB_PATH: 'relative/folio.sqlite' })
      .databasePath,
    'relative/folio.sqlite',
  )
  assert.equal(
    new DefaultConfig({ ...validEnv, DB_PATH: '/data/folio.sqlite' }).databasePath,
    '/data/folio.sqlite',
  )
  assert.throws(
    () => new DefaultConfig({ ...validEnv, NODE_ENV: 'production' }),
    /DB_PATH is required in production/,
  )
  for (const value of [undefined, '']) {
    assert.throws(
      () => new DefaultConfig({ ...validEnv, NODE_ENV: 'production', DB_PATH: value }),
      /DB_PATH is required in production/,
    )
  }
})

test('DefaultConfigは環境変数を検証し，設定値を保持する', () => {
  const config = new DefaultConfig({
    ...validEnv,
    DB_PATH: '/data/folio.sqlite',
    HOST: '0.0.0.0',
    PORT: '8080',
    NODE_ENV: 'development',
  })
  assert.equal(config.loginSecret, 'secret')
  assert.deepEqual(config.sessionKey, Buffer.alloc(32, 0xa1))
  assert.equal(config.databasePath, '/data/folio.sqlite')
  assert.equal(config.host, '0.0.0.0')
  assert.equal(config.port, 8080)
  assert.equal(config.development, true)
  const defaults = new DefaultConfig(validEnv)
  assert.equal(defaults.host, '127.0.0.1')
  assert.equal(defaults.port, 3000)
  assert.equal(defaults.development, false)
  assert.equal(new DefaultConfig({ ...validEnv, PORT: '0' }).port, 0)
  assert.equal(new DefaultConfig({ ...validEnv, NODE_ENV: 'test' }).development, false)
})

test('ログインシークレットとセッション暗号キーは有効な値を必須とする', () => {
  assert.throws(
    () => new DefaultConfig({ ...validEnv, LOGIN_SECRET: '' }),
    /LOGIN_SECRET is required/,
  )
  assert.throws(
    () => new DefaultConfig({ SESSION_KEY: validEnv.SESSION_KEY }),
    /LOGIN_SECRET is required/,
  )
  for (const value of [undefined, '', '0'.repeat(63), 'z'.repeat(64)]) {
    assert.throws(() => new DefaultConfig({ ...validEnv, SESSION_KEY: value }), /SESSION_KEY/)
  }
})
