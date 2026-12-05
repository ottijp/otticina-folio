export interface Config {
  readonly loginSecret: string
  readonly sessionKey: Buffer
  readonly databasePath: string
  readonly host: string
  readonly port: number
  readonly development: boolean
}

export class DefaultConfig implements Config {
  readonly loginSecret: string
  readonly sessionKey: Buffer
  readonly databasePath: string
  readonly host: string
  readonly port: number
  readonly development: boolean

  constructor(env: NodeJS.ProcessEnv = process.env) {
    if (!env.LOGIN_SECRET) throw new Error('LOGIN_SECRET is required')
    const sessionKey = env.SESSION_KEY
    if (!sessionKey || !/^[a-fA-F0-9]{64}$/.test(sessionKey)) {
      throw new Error('SESSION_KEY must be a 32-byte key encoded as 64 hexadecimal characters')
    }
    this.loginSecret = env.LOGIN_SECRET
    this.sessionKey = Buffer.from(sessionKey, 'hex')
    if (!env.DB_PATH && env.NODE_ENV === 'production') {
      throw new Error('DB_PATH is required in production')
    }
    this.databasePath = env.DB_PATH || 'data/folio.sqlite'
    this.host = env.HOST ?? '127.0.0.1'
    this.port = Number(env.PORT ?? 3000)
    this.development = env.NODE_ENV === 'development'
  }
}
