import { Navigate, Outlet, useLocation } from 'react-router'
import type { SessionState } from '../useSession.js'

export function SessionGate({ session }: { session: SessionState }) {
  const { pathname } = useLocation()
  if (session === 'checking') return <p>ログイン状態を確認しています．</p>
  if (session === 'anonymous' && pathname !== '/login') return <Navigate to="/login" replace />
  if (session === 'authenticated' && pathname === '/login') return <Navigate to="/" replace />
  return <Outlet />
}
