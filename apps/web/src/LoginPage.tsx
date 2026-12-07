import { Button, TextInput } from '@otticina/ui'
import { useState } from 'react'
import type { FormEvent } from 'react'
import styles from './LoginPage.module.css'

export function LoginPage({ login }: { login: (secret: string) => Promise<void> }) {
  const [loginSecret, setLoginSecret] = useState('')
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    try {
      await login(loginSecret)
      setLoginSecret('')
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : String(error))
    }
  }
  return (
    <main className={styles.root}>
      <div className={styles.content}>
        <h1 className={styles.title}>Otticina Folio</h1>
        <form className={styles.form} onSubmit={submit}>
          <TextInput
            fullWidth
            label="login secret"
            value={loginSecret}
            onChange={(event) => setLoginSecret(event.target.value)}
            required
            type="password"
          />
          <Button type="submit" variant="primary" fullWidth>
            Login
          </Button>
        </form>
        {error && (
          <span role="alert" className={styles.error}>
            {error}
          </span>
        )}
      </div>
    </main>
  )
}
