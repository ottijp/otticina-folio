import type { Config } from '../src/config.js'

export class TestConfig implements Config {
  readonly loginSecret: string
  readonly sessionKey: Buffer
  readonly databasePath: string
  readonly host: string
  readonly port: number
  readonly development: boolean

  constructor(overrides: Partial<Config> = {}) {
    this.loginSecret = overrides.loginSecret ?? 'secret'
    this.sessionKey = overrides.sessionKey ?? Buffer.alloc(32, 1)
    this.databasePath = overrides.databasePath ?? ':memory:'
    this.host = overrides.host ?? '127.0.0.1'
    this.port = overrides.port ?? 0
    this.development = overrides.development ?? false
  }
}
