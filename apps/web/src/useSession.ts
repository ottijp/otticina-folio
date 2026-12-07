import { useEffect, useState } from 'react'
import { createApiClient } from './api.js'

export type SessionState = 'checking' | 'authenticated' | 'anonymous'

export function useSession() {
  const [session, setSession] = useState<SessionState>('checking')
  const [api] = useState(() => createApiClient(() => setSession('anonymous')))

  useEffect(() => {
    let active = true
    sessionStorage.removeItem('apiKey')
    localStorage.removeItem('apiUrl')
    api.checkSession().then(
      () => {
        if (active) setSession('authenticated')
      },
      () => {
        if (active) setSession('anonymous')
      },
    )
    return () => {
      active = false
    }
  }, [api])

  async function login(secret: string) {
    await api.login(secret)
    setSession('authenticated')
  }

  async function logout() {
    await api.logout()
    setSession('anonymous')
  }

  return { api, session, login, logout }
}
