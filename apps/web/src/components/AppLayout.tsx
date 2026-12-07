import { ActionTooltip, Button, IconButton } from '@otticina/ui'
import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import styles from './AppLayout.module.css'

export function AppLayout({ logout }: { logout: () => Promise<void> }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [error, setError] = useState('')
  async function handleLogout() {
    try {
      await logout()
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : String(error))
    }
  }
  return (
    <div className={styles.root}>
      <ActionTooltip />
      <header className={styles.header}>
        <h1 className={styles.title}>Otticina Folio</h1>
        <nav aria-label="画面操作">
          <Button onClick={() => navigate(pathname === '/feeds' ? '/' : '/feeds')}>
            {pathname === '/feeds' ? '記事に戻る' : '購読を整理'}
          </Button>
          <IconButton icon={LogOut} aria-label="Logout" onClick={handleLogout} />
        </nav>
      </header>
      {error && (
        <div role="alert" className={styles.error}>
          {error}
        </div>
      )}
      <Outlet />
    </div>
  )
}
